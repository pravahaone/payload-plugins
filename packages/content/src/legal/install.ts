import type { Config } from 'payload'

import { checkLegalDocuments, type LegalDocumentCheck } from './check'
import { refreshLegalDocumentsTask } from './refresh'

/** Returns the start-up report's sentences on one document's check. */
const reportLines = (check: LegalDocumentCheck): string[] => {
  const name = `"${check.title}"`
  const names = (gaps: { name: string }[]) =>
    gaps.map((gap) => gap.name).join(', ')
  return [
    ...check.moved.map((moved) => {
      const locales =
        moved.locales.length > 0 ? ` (${moved.locales.join(', ')})` : ''
      const configurationNow =
        moved.now === null ? 'has no such setting' : `says ${moved.now}`
      const draftNote = check.refreshed ? ', and a draft says so' : ''
      const stated = `${name} states ${moved.name} as ${moved.stated}${locales}`
      return `${stated}; the configuration now ${configurationNow}${draftNote}.`
    }),
    ...(check.features.uncovered.length > 0
      ? [
          `${name} does not cover ${names(check.features.uncovered)}, switched on.`,
        ]
      : []),
    ...(check.features.dropped.length > 0
      ? [`${name} covers ${names(check.features.dropped)}, switched off.`]
      : []),
  ]
}

/**
 * Installs what `legal.policy` adds to the legal documents: the hourly job
 * that drafts a document again when a value it states changes and emails
 * whoever keeps the text, and a start-up report of each published document
 * that states something no longer so. With `disabled`, the job is
 * registered, since the jobs' schema names it, and does nothing; there is
 * no report.
 */
export const installLegalPolicy = (
  config: Config,
  { disabled = false }: { disabled?: boolean } = {},
) => {
  config.jobs = {
    ...config.jobs,
    tasks: [...(config.jobs?.tasks ?? []), refreshLegalDocumentsTask as never],
  }
  if (disabled) return
  const onInit = config.onInit
  config.onInit = async (payload) => {
    await onInit?.(payload)
    // Never stops the start: before the first migration there is no table.
    const checks = await checkLegalDocuments(payload).catch(() => [])
    for (const line of checks
      .filter((check) => check.published)
      .flatMap(reportLines)) {
      payload.logger.warn(`legal: ${line}`)
    }
  }
}
