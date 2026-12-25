import type { CollectionSlug, Endpoint } from 'payload'

import { requireUser } from '@pravahaone/shared/payload'

import {
  getAuthorshipRecordFields,
  getUserRecordFields,
} from '../../account/records-registry'

/**
 * The journal events whose `detail` is only about the person: their own acts
 * and what was done to their account. Others name another person, or are
 * staff's own words, and are exported without it.
 */
const OWN_DETAIL = new Set([
  'age-restricted',
  'age-restriction-lifted',
  'closed',
  'closure-requested',
  'email-added',
  'email-changed',
  'erased',
  'phone-changed',
  'phone-verified',
  'restored',
  'roles-changed',
  'sms-consent-ended',
  'sms-consent-given',
  'terms-accepted',
  'tiers-changed',
])

/**
 * Read on their own below: the account itself, its journal as its history,
 * and the second factor, which holds only a secret.
 */
const READ_APART = new Set(['twoFactors', 'user-journal', 'users'])

/**
 * Better Auth's sign-in records, and the columns of each that are about the
 * person.
 */
const SIGN_IN_RECORDS: Record<string, Record<string, true>> = {
  accounts: { providerId: true },
  passkeys: { deviceType: true, name: true },
  sessions: { expiresAt: true, ipAddress: true, userAgent: true },
}

/**
 * The `GET /api/users/export-data` endpoint, which answers one JSON file of
 * what the app holds about the signed-in member. Their account as they may read
 * it; every record the records registry finds pointing at them
 * (`getUserRecordFields`), each read with their own access, so a staff-only
 * field or collection stays out, save a consent record, read whole, and a
 * record a plugin reads for them (`exportWith`), as it answers; what they sent
 * while signed in (`getAuthorshipRecordFields`), whole; their sign-ins, linked
 * providers and passkeys, without a token or a key; and the account's history
 * from the journal, without who on staff acted. A collection they may not read
 * is logged. A plugin's records are in it by relating to the account. Another
 * person's profile that names this one is not.
 */
export const exportDataEndpoint: Endpoint = {
  method: 'get',
  path: '/export-data',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const account = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: user.id,
      overrideAccess: false,
      req,
    })

    const records: Record<string, unknown[]> = {}
    const add = (collection: string, docs: unknown[]) => {
      const kept = (records[collection] ??= [])
      for (const doc of docs) {
        const id = (doc as { id?: unknown }).id
        if (!kept.some((each) => (each as { id?: unknown }).id === id)) {
          kept.push(doc)
        }
      }
    }
    const getUserRecords = async (
      collection: string,
      field: string,
      overrideAccess: boolean,
    ) => {
      try {
        const { docs } = await payload.find({
          collection: collection as CollectionSlug,
          depth: 0,
          overrideAccess,
          pagination: false,
          req,
          where: { [field]: { equals: user.id } },
        })
        if (docs.length > 0) add(collection, docs)
      } catch (error) {
        // A collection the member may not read is left out of the file, and
        // a warning is logged, so the app can mark the field to be exported
        // whole.
        payload.logger.warn({
          err: error,
          msg: `profile: the data export left out ${collection}.${field}, which the member may not read`,
          userId: String(user.id),
        })
      }
    }

    for (const { collection, exportWith, field, whole } of getUserRecordFields(
      payload,
    )) {
      if (READ_APART.has(collection)) continue
      if (exportWith) {
        add(collection, await exportWith({ req, userId: user.id }))
      } else {
        await getUserRecords(collection, field, Boolean(whole))
      }
    }
    // What Better Auth keeps about the person's sign-ins, without a token,
    // a key or a secret.
    for (const [collection, select] of Object.entries(SIGN_IN_RECORDS)) {
      if (!payload.collections[collection as CollectionSlug]) continue
      const { docs } = await payload.find({
        collection: collection as CollectionSlug,
        depth: 0,
        overrideAccess: true,
        pagination: false,
        req,
        select: { ...select, createdAt: true },
        where: { user: { equals: user.id } },
      })
      if (docs.length > 0) add(collection, docs)
    }
    for (const { collection, field } of getAuthorshipRecordFields(payload)) {
      await getUserRecords(collection, field, true)
    }

    // The account's history, without who on staff acted.
    const journal = await payload.find({
      collection: 'user-journal',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      select: { createdAt: true, detail: true, event: true },
      sort: 'createdAt',
      where: { user: { equals: user.id } },
    })
    const history = journal.docs.map(({ createdAt, detail, event }) => ({
      at: createdAt,
      event,
      ...(detail && OWN_DETAIL.has(String(event)) ? { detail } : {}),
    }))

    // answer: the member's own data, as a file to keep
    return new Response(
      JSON.stringify(
        { account, exportedAt: new Date().toISOString(), history, records },
        null,
        2,
      ),
      {
        headers: {
          'Content-Disposition': 'attachment; filename="my-data.json"',
          'Content-Type': 'application/json; charset=utf-8',
        },
      },
    )
  },
}
