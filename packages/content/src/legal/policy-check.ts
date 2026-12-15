// server-strings: staff — the legal documents' check is the admin
// panel's, for whoever keeps the legal text
import type { CollectionBeforeChangeHook, Endpoint } from 'payload'

import { canUpdateLegalDocuments } from '../access'
import type { LegalDocument } from '../types'
import { checkLegalDocuments, getCurrentStatedValues } from './check'
import { labelChecks } from './labels'
import { replaceStatedValues } from './values'

/**
 * The `GET /api/legal-documents/policy-check` endpoint: each legal document,
 * or the one `?id=` names, checked against the configuration. Someone who
 * does not keep the legal text gets an empty answer rather than a refusal.
 */
export const policyCheckEndpoint: Endpoint = {
  method: 'get',
  path: '/policy-check',
  handler: async (req) => {
    if (!canUpdateLegalDocuments({ req })) {
      return Response.json({ documents: [], keeps: false })
    }
    const id = req.searchParams.get('id') ?? undefined
    const checks = await checkLegalDocuments(req.payload, { id })
    return Response.json({
      documents: labelChecks(req.payload, req.i18n, checks),
      keeps: true,
    })
  },
}

/** Returns a localized value, each locale's body passed through `change`. */
const eachLanguage = (value: unknown, change: (body: unknown) => unknown) =>
  value && typeof value === 'object' && !('root' in value)
    ? Object.fromEntries(
        Object.entries(value).map(([locale, body]) => [locale, change(body)]),
      )
    : change(value)

/**
 * Fills each value a setting decides, wherever the text states it, from
 * the configuration as it is when the document is saved, and empties one
 * whose setting no longer applies: a draft shows what publishing it would
 * promise, and the published text keeps what it promised until the next
 * save.
 */
export const setLegalValues: CollectionBeforeChangeHook<
  LegalDocument
> = async ({ data, req }) => {
  if (!data || !('body' in data) || !data.body) return data
  const values = await getCurrentStatedValues(req.payload)
  if (values.size === 0) return data
  return {
    ...data,
    body: eachLanguage(data.body, (body) => replaceStatedValues(body, values)),
  }
}
