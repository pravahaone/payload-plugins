// server-strings: staff — the legal documents' check is the admin
// panel's, for whoever keeps the legal text
import type {
  CollectionBeforeChangeHook,
  Endpoint,
  PayloadRequest,
} from 'payload'

import { hasAnyPermission } from '../access'
import type { LegalDocument } from '../types'
import { checkLegalDocuments, statedNow } from './check'
import { labeledChecks } from './labels'
import { withValues } from './values'

/** Whether the caller keeps the legal text. */
const updateLegalDocuments = (req: PayloadRequest): boolean =>
  hasAnyPermission(req, 'updateLegalDocuments')

/**
 * `GET /api/legal-documents/policy-check`: each legal document checked
 * against the configuration, or the one `?id=` names, for the document's
 * sidebar. Someone who does not keep the legal text is told nothing,
 * rather than refused.
 */
export const policyCheckEndpoint: Endpoint = {
  method: 'get',
  path: '/policy-check',
  handler: async (req) => {
    if (!updateLegalDocuments(req)) {
      return Response.json({ documents: [], keeps: false })
    }
    const id = req.searchParams.get('id') ?? undefined
    const checks = await checkLegalDocuments(req.payload, { id })
    return Response.json({
      documents: labeledChecks(req.payload, req.i18n, checks),
      keeps: true,
    })
  },
}

/** A localized field's value, one language's or every language's, with each language's body passed through `change`. */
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
export const fillLegalValues: CollectionBeforeChangeHook<
  LegalDocument
> = async ({ data, req }) => {
  if (!data || !('body' in data) || !data.body) return data
  const values = await statedNow(req.payload)
  if (values.size === 0) return data
  return {
    ...data,
    body: eachLanguage(data.body, (body) => withValues(body, values)),
  }
}
