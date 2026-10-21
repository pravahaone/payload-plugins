import type { Config } from 'payload'

import { checkLegalDocuments, type LegalDocumentCheck } from './check'
import { refreshLegalDocumentsTask } from './refresh'

/** Returns the start-up report's sentences on one document's check. */
const reportLines = (check: LegalDocumentCheck): string[] => {
  const name = `"${check.title}"`
  const names = (gaps: { name: string }[]) =>
    gaps.map((gap) => gap.name).join(', ')
  return [
    ...check.moved.map(
      (moved) =>
        `${name} states ${moved.name} as ${moved.stated}${moved.locales.length > 0 ? ` (${moved.locales.join(', ')})` : ''}; the configuration now ${moved.now === null ? 'has no such setting' : `says ${moved.now}`}${check.refreshed ? ', and a draft says so' : ''}.`,
    ),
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
 * The legal documents' part where the site passes its policy: the hourly
 * job that drafts a document anew when a value it states moves and mails
 * whoever keeps the text, and the boot report's word on each published
 * document that states something no longer so.
 */
export const installLegalPolicy = (config: Config) => {
  config.jobs = {
    ...config.jobs,
    tasks: [...(config.jobs?.tasks ?? []), refreshLegalDocumentsTask as never],
  }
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
