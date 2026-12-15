import type { I18nClient } from '@payloadcms/translations'
import type { Payload, PayloadRequest } from 'payload'

import { hasAnyPermission } from '../access'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
import type { ContentTranslationKeys } from '../translations'
import { checkLegalDocuments } from './check'
import {
  formatStaleFindings,
  formatUnfinishedFindings,
  type LegalT,
} from './findings'
import { labelChecks } from './labels'

/**
 * One thing a dashboard asks of whoever may act on it: `required` stands
 * until someone acts, `step` is a step of setting the app up, done or not.
 */
type AdminNudge = {
  details?: readonly string[]
  done?: boolean
  /** Where to act, as a path inside the admin (`/collections/pages/3`). */
  href?: `/${string}`
  id: string
  kind: 'required' | 'step'
  title: string
}

/** The legal documents an app publishes before opening, and each one's step. */
const REQUIRED: readonly [string, ContentTranslationKeys][] = [
  ['terms', 'content:legal.nudges.publishTerms'],
  ['privacy', 'content:legal.nudges.publishPrivacy'],
  ['cookies', 'content:legal.nudges.publishCookies'],
]

/**
 * The legal documents' dashboard items for whoever keeps the legal text:
 * each published document that states a value the configuration now
 * decides otherwise, or covers a feature switched off or misses one
 * switched on; and a setup step for each of the terms, the privacy and the
 * cookie policies, and each other legal document, done once it is
 * published, saying what keeps a draft from being published.
 */
export const legalNudges: {
  for: (asker: Pick<PayloadRequest, 'payload' | 'user'>) => boolean
  nudges: (context: {
    i18n: I18nClient
    payload: Payload
  }) => Promise<readonly AdminNudge[]>
} = {
  for: (asker) => hasAnyPermission(asker, 'updateLegalDocuments'),
  nudges: async ({ i18n, payload }) => {
    const t = i18n.t as unknown as LegalT
    const collection = getSlug(getContentSlugMap(payload), 'legalDocuments')
    const checks = labelChecks(
      payload,
      i18n,
      await checkLegalDocuments(payload),
    )
    const at = (id: number | string): `/${string}` =>
      `/collections/${collection}/${String(id)}`

    const attention = checks
      .filter((check) => check.published)
      .flatMap((check): AdminNudge[] => {
        const details = formatStaleFindings(t, check)
        return details.length > 0
          ? [
              {
                details,
                href: at(check.id),
                id: `stale-${String(check.id)}`,
                kind: 'required',
                title: check.title,
              },
            ]
          : []
      })
    const toFinish = (check: (typeof checks)[number]) =>
      check.published
        ? []
        : [
            ...formatUnfinishedFindings(t, check),
            ...formatStaleFindings(t, check),
          ]
    const required = REQUIRED.map(([type, title]): AdminNudge => {
      const check = checks.find((candidate) => candidate.type === type)
      return {
        details: check ? toFinish(check) : [t('content:legal.nudges.none')],
        done: Boolean(check?.published),
        href: check ? at(check.id) : `/collections/${collection}`,
        id: `publish-${type}`,
        kind: 'step',
        title: t(title),
      }
    })
    const others = checks
      .filter((check) => !REQUIRED.some(([type]) => type === check.type))
      .map((check): AdminNudge => ({
        details: toFinish(check),
        done: check.published,
        href: at(check.id),
        id: `publish-${String(check.id)}`,
        kind: 'step',
        title: t('content:legal.nudges.publishOther', { title: check.title }),
      }))
    return [...attention, ...required, ...others]
  },
}
