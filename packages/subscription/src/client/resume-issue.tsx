'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import { getFormErrorMessage, FormRefusal } from '@pravahaone/shared'

import { ISSUES_SLUG } from '../slugs'
import type {
  SubscriptionTranslationKeys,
  SubscriptionTranslations,
} from '../translations'

/**
 * The Resume button on an issue's own page, for a send that failed: it
 * carries the send on to those it had not reached. A digest has no document
 * of its own, so this is where it is resumed from.
 */
export function ResumeIssue() {
  const { i18n, t } = useTranslation<
    SubscriptionTranslations,
    SubscriptionTranslationKeys
  >()
  const { config } = useConfig()
  const { id } = useDocumentInfo()
  const status = useFormFields(
    ([fields]) => fields?.status?.value as string | undefined,
  )
  // The request's pending state is React's transition, as in Payload's own
  // plugins, so the admin panel needs no query client from the app.
  const [resuming, startResuming] = useTransition()
  const [resumed, setResumed] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const resume = () => {
    setFailure(null)
    startResuming(async () => {
      try {
        const response = await requests.post(
          formatAdminURL({
            apiRoute: config.routes.api,
            path: `/${ISSUES_SLUG}/${String(id)}/resume`,
          }),
          {
            headers: {
              'Accept-Language': i18n.language,
              'Content-Type': 'application/json',
            },
          },
        )
        if (!response.ok) {
          const data: unknown = await response.json().catch(() => null)
          throw new FormRefusal(
            parseErrorResponse({ body: data }).nonFieldErrors[0]?.message ||
              t('subscription:status.couldNotResume'),
          )
        }
        setResumed(true)
      } catch (error) {
        setFailure(error)
      }
    })
  }

  if (!id || status !== 'failed') return null

  return (
    <div style={{ marginBottom: '1rem' }}>
      <Button
        buttonStyle="secondary"
        disabled={resuming || resumed}
        margin={false}
        onClick={resume}
        size="medium"
      >
        {t('subscription:status.resume')}
      </Button>
      <div style={{ marginTop: '0.5rem' }}>
        {resumed
          ? t('subscription:status.resumed')
          : getFormErrorMessage(
              failure,
              t('subscription:status.couldNotResume'),
            )}
      </div>
    </div>
  )
}
