'use client'

import { useState } from 'react'

import {
  Button,
  TextareaInput,
  TextInput,
  useConfig,
  useDocumentInfo,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import type {
  ProfileTranslationKeys,
  ProfileTranslations,
} from '../translations'

type StartState = 'conflict' | 'error' | 'idle' | 'sending' | 'sent'

/**
 * Staff button on the surviving user's document that starts a merge: it
 * mails both sides and creates a `user-merge-requests` row, and merges
 * nothing. The document's own id is the survivor; `ExecuteMergePanel`, on
 * the merge request, finishes it once both sides confirm.
 */
export function StartMergeButton() {
  const { i18n, t } = useTranslation<
    ProfileTranslations,
    ProfileTranslationKeys
  >()
  const { config } = useConfig()
  const { collectionSlug, id } = useDocumentInfo()
  const [loserEmail, setLoserEmail] = useState('')
  const [note, setNote] = useState('')
  const [state, setState] = useState<StartState>('idle')
  const [message, setMessage] = useState<null | string>(null)

  const disabled = state === 'sending' || state === 'sent'

  const start = async () => {
    if (!id || disabled || !loserEmail.trim()) return

    setState('sending')
    setMessage(null)

    try {
      const response = await requests.post(
        formatAdminURL({
          apiRoute: config.routes.api,
          path: `/${collectionSlug}/${String(id)}/merge-requests`,
        }),
        {
          body: JSON.stringify({
            loserEmail: loserEmail.trim(),
            note: note.trim() || undefined,
          }),
          headers: {
            'Accept-Language': i18n.language,
            'Content-Type': 'application/json',
          },
        },
      )
      const data = (await response.json().catch(() => ({}))) as {
        failedSides?: string[]
        message?: string
        ok?: boolean
      }

      if (response.status === 409) {
        setState('conflict')
        setMessage(data.message ?? t('profile:panel.merge.inProgress'))
        return
      }

      if (!response.ok || !data.ok) {
        setState('error')
        setMessage(data.message ?? t('profile:panel.merge.couldNotStart'))
        return
      }

      setState('sent')
      setMessage(
        data.failedSides && data.failedSides.length > 0
          ? t('profile:panel.merge.emailsFailed', {
              sides: data.failedSides.join(', '),
            })
          : t('profile:panel.merge.emailsSent'),
      )
    } catch {
      setState('error')
      setMessage(t('profile:panel.merge.couldNotStart'))
    }
  }

  return (
    <div
      style={{ marginBottom: '1rem', marginTop: '0.5rem', maxWidth: '28rem' }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
        {t('profile:panel.merge.startHeading')}
      </div>
      <div
        style={{ color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}
      >
        {t('profile:panel.merge.startDescription')}
      </div>
      <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <TextInput
          label={t('profile:panel.merge.loserLabel')}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setLoserEmail(event.target.value)
          }
          path="mergeLoserEmail"
          placeholder={t('profile:panel.merge.loserPlaceholder')}
          readOnly={disabled}
          value={loserEmail}
        />
        <TextareaInput
          label={t('profile:panel.merge.noteLabel')}
          onChange={(event) => setNote(event.target.value)}
          path="mergeNote"
          placeholder={t('profile:panel.merge.notePlaceholder')}
          readOnly={disabled}
          rows={2}
          value={note}
        />
      </div>
      <Button
        buttonStyle="secondary"
        disabled={disabled || !loserEmail.trim()}
        margin={false}
        onClick={() => void start()}
        size="medium"
      >
        {state === 'sending'
          ? t('profile:panel.merge.starting')
          : t('profile:panel.merge.start')}
      </Button>

      <div aria-live="polite" role="status">
        {message ? (
          <div
            style={{
              color:
                state === 'error' || state === 'conflict'
                  ? 'var(--color-text-danger)'
                  : 'var(--color-text-secondary)',
              marginTop: '0.5rem',
            }}
          >
            {message}
          </div>
        ) : null}
      </div>
    </div>
  )
}
