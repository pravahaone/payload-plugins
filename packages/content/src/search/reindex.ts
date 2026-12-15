// server-strings: staff — the Reindex button is in the admin panel, and
// its sentences are Payload's own, in the panel's language
import {
  addLocalesToRequestFromData,
  getAccessResults,
  headersWithCors,
  type CollectionSlug,
  type PayloadHandler,
} from 'payload'

import { throwOnBulkErrors, withTransaction } from '@pravahaone/shared/payload'

import { getSearchableRegistrations } from './registry'
import { SEARCH_SLUG, syncEveryLanguage } from './sync'

/** How many documents a reindex reads at a time. */
const BATCH = 50

/**
 * The admin panel's Reindex endpoint, in place of the search plugin's: for
 * each collection asked for, its rows are dropped and every document is
 * synced again in every locale (`syncEveryLanguage`), so a document
 * published in one locale alone keeps its row. Who may use it is the
 * search plugin's rule: whoever may create, update and delete index rows.
 * It runs in one transaction, so a failure leaves the index as it was.
 */
export const reindexEveryLanguage: PayloadHandler = async (req) => {
  addLocalesToRequestFromData(req)
  const { payload, t } = req
  const headers = headersWithCors({ headers: new Headers(), req })
  const body = (await req.json?.().catch(() => null)) as null | {
    collections?: unknown
  }
  const asked = Array.isArray(body?.collections)
    ? body.collections.filter(
        (each): each is string => typeof each === 'string',
      )
    : []

  const rights = (await getAccessResults({ req })).collections?.[SEARCH_SLUG]
  if (!rights?.create || !rights.update || !rights.delete) {
    return Response.json(
      { message: t('error:notAllowedToPerformAction') },
      { headers, status: 401 },
    )
  }
  const indexed = new Set(
    getSearchableRegistrations(payload).map((each) => each.collection),
  )
  if (asked.length === 0 || !asked.every((each) => indexed.has(each))) {
    return Response.json(
      { message: t('error:invalidRequestArgs', { args: `'collections'` }) },
      { headers, status: 400 },
    )
  }

  let total = 0
  let written = 0
  try {
    await withTransaction(req, async () => {
      for (const collection of asked) {
        throwOnBulkErrors(
          await payload.delete({
            collection: SEARCH_SLUG,
            depth: 0,
            overrideAccess: true,
            req,
            where: { 'doc.relationTo': { equals: collection } },
          }),
        )
        for (let page = 1; ; page += 1) {
          const { docs, hasNextPage } = (await payload.find({
            collection: collection as CollectionSlug,
            depth: 0,
            limit: BATCH,
            overrideAccess: true,
            page,
            req,
            select: { id: true } as never,
            sort: 'id',
          })) as unknown as {
            docs: { id: number | string }[]
            hasNextPage: boolean
          }
          for (const doc of docs) {
            total += 1
            if (
              (await syncEveryLanguage({ collection, id: doc.id, req })) > 0
            ) {
              written += 1
            }
          }
          if (!hasNextPage) break
        }
      }
    })
  } catch (err) {
    payload.logger.error({
      err,
      msg: 'search: the reindex failed; nothing changed.',
    })
    return Response.json(
      { message: err instanceof Error ? err.message : String(err) },
      { headers, status: 500 },
    )
  }
  return Response.json(
    {
      message: t('general:successfullyReindexed', {
        collections: asked.join(', '),
        count: written,
        skips: total - written,
        total,
      }),
    },
    { headers, status: 200 },
  )
}
