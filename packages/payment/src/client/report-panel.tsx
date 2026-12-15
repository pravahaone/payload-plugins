'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  TextareaInput,
  TextInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useRouter,
  toast,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import { getFormErrorMessage, FormRefusal } from '@pravahaone/shared'

import { parseAmount, formatAmountInput } from '../lib/format-amount'
import { PAYMENT_REPORTS_SLUG } from '../slugs'
import type {
  PaymentTranslationKeys,
  PaymentTranslations,
} from '../translations'

/**
 * The panel on a reported payment's edit view while it is open: record it
 * as received (a check in hand, a Zelle seen to arrive), the amount
 * correctable, or close it with a reason when nothing came. The endpoints
 * decide who may; the panel shows their refusals as they are worded.
 */
export function ReportPanel() {
  const { i18n, t } = useTranslation<
    PaymentTranslations,
    PaymentTranslationKeys
  >()
  const { config } = useConfig()
  const router = useRouter()
  const { id } = useDocumentInfo()
  const status = useFormFields(
    ([fields]) => fields?.status?.value as string | undefined,
  )
  const reported = useFormFields(
    ([fields]) => (fields?.amount?.value as number | undefined) ?? 0,
  )
  const currency = useFormFields(
    ([fields]) => (fields?.currency?.value as string | undefined) ?? 'usd',
  )
  const [amount, setAmount] = useState<null | string>(null)
  const [reason, setReason] = useState('')

  // The request's pending state is React's transition, as Payload's own
  // plugins keep theirs: the panel asks the app for no query client.
  const [busy, startSending] = useTransition()
  const send = ({
    body,
    done,
    path,
  }: {
    body: unknown
    done: string
    path: `/${string}`
  }) => {
    startSending(async () => {
      try {
        const response = await requests.post(
          formatAdminURL({
            apiRoute: config.routes.api,
            path,
            serverURL: config.serverURL,
          }),
          {
            body: JSON.stringify(body),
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
              t('payment:paymentReports.failed'),
          )
        }
        setReason('')
        toast.success(done)
        router.refresh()
      } catch (error) {
        toast.error(
          getFormErrorMessage(error, t('payment:paymentReports.failed')),
        )
      }
    })
  }

  if (!id || status !== 'open') return null
  const shown = amount ?? formatAmountInput(reported, currency)
  const received = parseAmount(shown, currency) ?? 0
  const muted: React.CSSProperties = {
    color: 'var(--color-text-secondary)',
    margin: 0,
  }
  const box: React.CSSProperties = {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-medium)',
    display: 'grid',
    gap: '1rem',
    marginBottom: '1.5rem',
    padding: '1rem',
  }

  return (
    <div style={box}>
      <p style={{ fontWeight: 600, margin: 0 }}>
        {t('payment:paymentReports.receiveHeading')}
      </p>
      <p style={muted}>{t('payment:paymentReports.receiveIntro')}</p>
      <div style={{ width: '10rem' }}>
        <TextInput
          label={t('payment:paymentReports.receiveAmount')}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setAmount(event.target.value)
          }
          path="receiveAmount"
          value={shown}
        />
      </div>
      <div>
        <Button
          disabled={busy || !Number.isInteger(received) || received <= 0}
          margin={false}
          onClick={() =>
            send({
              body: { amount: received },
              done: t('payment:paymentReports.received'),
              path: `/${PAYMENT_REPORTS_SLUG}/${String(id)}/receive`,
            })
          }
        >
          {busy
            ? t('payment:paymentReports.working')
            : t('payment:paymentReports.receive')}
        </Button>
      </div>
      <p style={{ fontWeight: 600, margin: 0 }}>
        {t('payment:paymentReports.closeHeading')}
      </p>
      <TextareaInput
        label={t('payment:paymentReports.closeReason')}
        onChange={(event) => setReason(event.target.value)}
        path="closeReason"
        rows={2}
        value={reason}
      />
      <div>
        <Button
          buttonStyle="secondary"
          disabled={busy || !reason.trim()}
          margin={false}
          onClick={() =>
            send({
              body: { reason: reason.trim() },
              done: t('payment:paymentReports.closed'),
              path: `/${PAYMENT_REPORTS_SLUG}/${String(id)}/close`,
            })
          }
        >
          {t('payment:paymentReports.close')}
        </Button>
      </div>
    </div>
  )
}
