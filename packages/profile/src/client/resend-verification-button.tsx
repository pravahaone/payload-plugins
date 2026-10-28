'use client'

import { useState } from 'react'

import {
  Button,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import type {
  ProfileTranslationKeys,
  ProfileTranslations,
} from '../translations'

type SendState = 'idle' | 'sending' | 'sent' | 'already-verified' | 'error'

/**
 * Staff button on a user's document that resends the verification email; it
 * reads the sibling `emailVerified` field and renders nothing once it is
 * true. The endpoint, not this component, checks who may call it.
 */
export function ResendVerificationButton() {
  const { i18n, t } = useTranslation<
    ProfileTranslations,
    ProfileTranslationKeys
  >()
  const { config } = useConfig()
  const { collectionSlug, id } = useDocumentInfo()
  const emailVerified = useFormFields(
    ([fields]) => fields?.emailVerified?.value as boolean | undefined,
  )
  const [state, setState] = useState<SendState>('idle')

  if (emailVerified) {
    return null
  }

  const resend = async () => {
    if (!id || state === 'sending') {
      return
    }

    setState('sending')

    try {
      const response = await requests.post(
        formatAdminURL({
          apiRoute: config.routes.api,
          path: `/${collectionSlug}/${String(id)}/resend-verification`,
        }),
        { headers: { 'Accept-Language': i18n.language } },
      )
      const data = (await response.json().catch(() => ({}))) as {
        alreadyVerified?: boolean
        error?: string
        ok?: boolean
      }

      if (!response.ok || !data.ok) {
        setState('error')
        return
      }

      setState(data.alreadyVerified ? 'already-verified' : 'sent')
    } catch {
      setState('error')
    }
  }

  const label =
    state === 'sending'
      ? t('profile:panel.verification.sending')
      : state === 'sent'
        ? t('profile:panel.verification.sent')
        : t('profile:panel.verification.resend')

  return (
    <div style={{ marginBottom: '1rem', marginTop: '0.5rem' }}>
      <Button
        buttonStyle="secondary"
        disabled={state === 'sending' || state === 'sent'}
        margin={false}
        onClick={() => void resend()}
        size="medium"
      >
        {label}
      </Button>

      <div aria-live="polite" role="status">
        {state === 'sent' ? (
          <div
            style={{
              color: 'var(--color-text-secondary)',
              marginTop: '0.5rem',
            }}
          >
            {t('profile:panel.verification.sentNote')}
          </div>
        ) : null}
        {state === 'already-verified' ? (
          <div
            style={{
              color: 'var(--color-text-secondary)',
              marginTop: '0.5rem',
            }}
          >
            {t('profile:panel.verification.alreadyVerified')}
          </div>
        ) : null}
        {state === 'error' ? (
          <div
            style={{ color: 'var(--color-text-danger)', marginTop: '0.5rem' }}
          >
            {t('profile:panel.verification.couldNotSend')}
          </div>
        ) : null}
      </div>
    </div>
  )
}
