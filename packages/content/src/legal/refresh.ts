import type { PayloadRequest, TaskConfig } from 'payload'

import { sendLegalNotice } from '../email/legal-notice'
import { getContentOptions, getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
import { checkLegalDocuments } from './check'
import { formatStaleFindings, type LabeledCheck, type LegalT } from './findings'
import { labelChecks } from './labels'
import { splitByLocale } from './values'

const REFRESH_LEGAL_DOCUMENTS_TASK = 'contentRefreshLegalDocuments'

/**
 * Returns the key the findings last emailed about a document are kept
 * under, so the same ones are emailed once.
 */
const toldKey = (id: number | string): string => `content:legal:told:${id}`

/**
 * Returns what a published document no longer says that is so, as one
 * comparable string; empty where nothing.
 */
const staleness = (check: LabeledCheck): string =>
  check.moved.length === 0 &&
  check.features.uncovered.length === 0 &&
  check.features.dropped.length === 0
    ? ''
    : JSON.stringify([
        check.moved.map(({ name, now, stated }) => [name, stated, now]),
        check.features.uncovered.map(({ locales, name }) => [name, locales]),
        check.features.dropped.map(({ locales, name }) => [name, locales]),
      ])

/**
 * Drafts each published legal document whose text states a value the
 * configuration now decides otherwise again, in every language: saved over
 * its latest version, so a draft under way keeps its words and only the
 * values change. Nothing is published. Whoever keeps the legal text is
 * then emailed once about each document whose findings are new (a value
 * changed, a feature switched on that it does not cover or off that it
 * does), never again for the same ones.
 */
export const refreshLegalDocuments = async (
  req: PayloadRequest,
): Promise<{ drafted: number; told: number }> => {
  const { payload } = req
  const collection = getSlug(getContentSlugMap(payload), 'legalDocuments')
  let drafted = 0
  for (const check of await checkLegalDocuments(payload)) {
    if (check.moved.length === 0 || check.refreshed) continue
    const latest = await payload.findByID({
      collection,
      depth: 0,
      draft: true,
      id: check.id,
      locale: 'all',
      overrideAccess: true,
      // Not the job's request: a read in every language would leave its
      // locale set to all of them.
      select: { body: true },
    })
    // Saving the body again is what restates it: the collection fills
    // every declared value at each save.
    for (const [locale, body] of splitByLocale(latest.body)) {
      if (!body) continue
      await payload.update({
        collection,
        data: { body },
        depth: 0,
        draft: true,
        id: check.id,
        ...(locale ? { locale: locale as never } : {}),
        overrideAccess: true,
        req,
      })
    }
    drafted += 1
  }

  const t = req.i18n.t as unknown as LegalT
  const checks = labelChecks(
    payload,
    req.i18n,
    await checkLegalDocuments(payload),
  ).filter((check) => check.published)
  const fresh: [LabeledCheck, string][] = []
  for (const check of checks) {
    const now = staleness(check)
    const told = await payload.kv.get<{ findings: string }>(toldKey(check.id))
    if (now === '') {
      if (told !== null) await payload.kv.delete(toldKey(check.id))
    } else if (now !== told?.findings) {
      fresh.push([check, now])
    }
  }
  if (fresh.length > 0) {
    const told = await getContentOptions(payload).notify.legal({ payload, req })
    const sent = await sendLegalNotice({
      documents: fresh.map(([check]) => ({
        findings: formatStaleFindings(t, check),
        path: `/collections/${collection}/${String(check.id)}`,
        title: check.title,
      })),
      payload,
      recipients: [...new Set(told.filter(Boolean))],
      req,
    }).catch((error: unknown) => {
      payload.logger.error({
        err: error,
        msg: 'legal: the notice to whoever keeps the legal text failed',
      })
      return 0
    })
    // Recorded only once someone was told: with nobody to tell, or no email
    // sent, the next run tries again.
    if (sent === 0) return { drafted, told: 0 }
    for (const [check, now] of fresh) {
      await payload.kv.set(toldKey(check.id), { findings: now })
    }
  }
  return { drafted, told: fresh.length }
}

/**
 * The hourly job that checks the published legal documents against the
 * configuration (`refreshLegalDocuments`): a changed value is drafted
 * again, and whoever keeps the legal text is emailed about what is new.
 */
export const refreshLegalDocumentsTask: TaskConfig<{
  input: Record<string, never>
  output: { drafted: number; told: number }
}> = {
  slug: REFRESH_LEGAL_DOCUMENTS_TASK,
  inputSchema: [],
  outputSchema: [
    { name: 'drafted', type: 'number' },
    { name: 'told', type: 'number' },
  ],
  retries: 0,
  schedule: [{ cron: '0 20 * * * *', queue: 'default' }],
  // Registered while the plugin is disabled, since its slug is a value of
  // the jobs' task column; it then drafts and mails nothing.
  handler: async ({ req }) => ({
    output: getContentOptions(req.payload).disabled
      ? { drafted: 0, told: 0 }
      : await refreshLegalDocuments(req),
  }),
}
