'use client'

import {
  useConfig,
  useDocumentInfo,
  usePayloadAPI,
  useTranslation,
} from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'

import {
  formatStaleFindings,
  formatUnfinishedFindings,
  type LabeledCheck,
  type LegalT,
} from '../legal/findings'
import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'

const muted: React.CSSProperties = { color: 'var(--color-text-secondary)' }
const row: React.CSSProperties = { marginBottom: '0.5rem' }

/**
 * The legal document's policy check in the panel: what the document states
 * or covers that the app's policy no longer decides the same way, whether
 * a draft already restates the values, and what keeps its next version
 * from being published. It offers no action: a value is restated at every
 * save, and the plugin drafts a new version itself when a setting changes.
 */
export function LegalPolicyCheck() {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const { config } = useConfig()
  const { collectionSlug, id } = useDocumentInfo()

  // The checks the endpoint answers, and whether the caller keeps the
  // legal text, without which there are none; read with Payload's own hook.
  const [{ data, isError, isLoading }] = usePayloadAPI(
    id && collectionSlug
      ? formatAdminURL({
          apiRoute: config.routes.api,
          path: `/${collectionSlug}/policy-check`,
        })
      : '',
    { initialParams: { id: String(id) } },
  )
  const answered = data as
    | { documents?: LabeledCheck[]; keeps?: boolean }
    | undefined
  const keeps = answered?.keeps === true

  // Only whoever keeps the legal text is checked for.
  if (!id || !collectionSlug || (!isLoading && !isError && !keeps)) {
    return null
  }

  const check = keeps ? answered?.documents?.[0] : undefined
  const say = t as LegalT
  const findings = check
    ? [
        ...formatStaleFindings(say, check),
        ...formatUnfinishedFindings(say, check),
      ]
    : []

  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
        {t('content:legal.check.heading')}
      </div>
      {isLoading ? (
        <div style={{ ...row, ...muted }}>
          {t('content:legal.check.checking')}
        </div>
      ) : isError ? (
        <div style={{ ...row, ...muted }}>
          {t('content:legal.check.couldNotCheck')}
        </div>
      ) : check && findings.length === 0 ? (
        <div style={{ ...row, ...muted }}>
          {check.published
            ? t('content:legal.check.upToDate')
            : t('content:legal.check.readyToPublish')}
        </div>
      ) : (
        findings.map((finding) => (
          <div key={finding} style={row}>
            {finding}
          </div>
        ))
      )}
    </div>
  )
}
