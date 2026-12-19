import {
  APIError,
  docAccessOperation,
  docAccessOperationGlobal,
  type CollectionSlug,
  type Endpoint,
  type GlobalSlug,
} from 'payload'

import { getSourceLocale, readJsonBody } from '@pravahaone/shared/payload'

import { hasDrafts } from './has-drafts'
import { queueTask } from './hooks'
import { getTranslateOptions } from './options'

/** Where the action asks for a refresh. */
const REFRESH_PATH = '/translate/refresh'

// server-strings: staff — an editor asks from the admin panel, which is in the default language

/**
 * The `POST /api/translate/refresh` endpoint, which queues a new
 * translation of one locale of one document from its source locale, over
 * what is there (`{ kind, slug, id?, locale }`). Allowed to whoever may
 * update the document by its own access; the document must be one the
 * plugin translates, and the locale one of the app's other than the
 * document's source locale. The job writes a draft where the document
 * keeps drafts, and the answer's `draft` says which.
 */
export const refreshTranslationEndpoint: Endpoint = {
  method: 'post',
  path: REFRESH_PATH,
  handler: async (req) => {
    if (!req.user) throw new APIError('Sign in to ask for a translation.', 401)
    const body = await readJsonBody<{
      id?: unknown
      kind?: unknown
      locale?: unknown
      slug?: unknown
    }>(req)
    const kind = body.kind === 'global' ? 'global' : 'collection'
    const slug = typeof body.slug === 'string' ? body.slug : ''
    const id =
      typeof body.id === 'string' || typeof body.id === 'number'
        ? String(body.id)
        : undefined
    const locale = typeof body.locale === 'string' ? body.locale : ''

    const options = getTranslateOptions(req.payload)
    const localization = req.payload.config.localization
    if (!options.provider || !localization) {
      throw new APIError('No translation provider is configured.', 503)
    }
    if (!localization.localeCodes.includes(locale)) {
      throw new APIError('Choose a language other than the default.', 400)
    }
    const entry =
      kind === 'global' ? options.globals[slug] : options.collections[slug]
    if (!entry || entry.translate === false || (kind === 'collection' && !id)) {
      throw new APIError('This document is not set up for translation.', 400)
    }

    const permissions =
      kind === 'global'
        ? await docAccessOperationGlobal({
            globalConfig: req.payload.globals.config.find(
              (global) => global.slug === slug,
            )!,
            req,
          })
        : await docAccessOperation({
            id: id!,
            collection: req.payload.collections[slug as CollectionSlug]!,
            req,
          })
    if (!permissions.update) {
      throw new APIError('You may not change this document.', 403)
    }

    // The source is what a translation is made from, so a refresh of it
    // would write a machine's text over the original.
    const stored =
      kind === 'global'
        ? await req.payload.findGlobal({
            slug: slug as GlobalSlug,
            depth: 0,
            overrideAccess: true,
            req,
            select: { sourceLocale: true } as never,
          })
        : await req.payload.findByID({
            id: id!,
            collection: slug as CollectionSlug,
            depth: 0,
            disableErrors: true,
            overrideAccess: true,
            req,
            select: { sourceLocale: true } as never,
          })
    if (locale === getSourceLocale(req.payload, stored)) {
      throw new APIError(
        locale === localization.defaultLocale
          ? 'Choose a language other than the default.'
          : 'Choose a language other than the one this document was written in.',
        400,
      )
    }

    const config =
      kind === 'global'
        ? req.payload.globals.config.find((global) => global.slug === slug)
        : req.payload.collections[slug as CollectionSlug]?.config
    const draft = hasDrafts(config)
    await queueTask(req, { id, kind, locale, mode: 'refresh', slug })
    return Response.json({ draft, queued: true })
  },
}
