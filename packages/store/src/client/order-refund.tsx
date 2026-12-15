'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  TextInput,
  toast,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useRouter,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import {
  formatAmount,
  parseAmount,
  formatAmountInput,
} from '@pravahaone/payload-payment/lib'
import { getFormErrorMessage, FormRefusal } from '@pravahaone/shared'

import { ORDERS_SLUG } from '../slugs'
import type { StoreTranslationKeys, StoreTranslations } from '../translations'

/**
 * The refund panel on an order paid by card: an amount, the whole of what
 * is left unless staff change it, and a second press to confirm. The
 * endpoint decides who may and how much; the panel shows its refusal as
 * it is worded, and the order as it stands after.
 */
export function OrderRefund() {
  const { i18n, t } = useTranslation<StoreTranslations, StoreTranslationKeys>()
  const { config } = useConfig()
  const router = useRouter()
  const { id } = useDocumentInfo()
  const status = useFormFields(
    ([fields]) => fields?.['payment.status']?.value as string | undefined,
  )
  const total = useFormFields(
    ([fields]) =>
      (fields?.['lines.total']?.value as number | undefined) ??
      (fields?.amount?.value as number | undefined) ??
      0,
  )
  const refunded = useFormFields(
    ([fields]) =>
      (fields?.['payment.refundedAmount']?.value as number | undefined) ?? 0,
  )
  const currency = useFormFields(
    ([fields]) => (fields?.currency?.value as string | undefined) ?? 'USD',
  )
  const [shown, setShown] = useState<null | string>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, startSending] = useTransition()

  if (!id || (status !== 'paid' && status !== 'partiallyRefunded')) return null
  const left = total - refunded
  const typed = shown ?? formatAmountInput(left, currency)
  // Blank or not a number reads as 0, which is never valid.
  const amount = parseAmount(typed, currency) ?? 0
  const valid = amount >= 1 && amount <= left
  const money = (value: number) => formatAmount(value, currency, i18n.language)

  const send = () =>
    startSending(async () => {
      try {
        const response = await requests.post(
          formatAdminURL({
            apiRoute: config.routes.api,
            path: `/${ORDERS_SLUG}/${String(id)}/refund`,
            serverURL: config.serverURL,
          }),
          {
            body: JSON.stringify({ amount }),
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
              t('store:refund.failed'),
          )
        }
        setConfirming(false)
        setShown(null)
        toast.success(t('store:refund.done', { amount: money(amount) }))
        router.refresh()
      } catch (error) {
        toast.error(getFormErrorMessage(error, t('store:refund.failed')))
      }
    })

  return (
    <div
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-medium)',
        display: 'grid',
        gap: '1rem',
        marginBottom: '1.5rem',
        padding: '1rem',
      }}
    >
      <p style={{ fontWeight: 600, margin: 0 }}>{t('store:refund.heading')}</p>
      <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>
        {t('store:refund.left', { amount: money(left), total: money(total) })}
      </p>
      <div style={{ width: '10rem' }}>
        <TextInput
          label={t('store:refund.amount')}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
            setConfirming(false)
            setShown(event.target.value)
          }}
          path="refundAmount"
          value={typed}
        />
      </div>
      <div>
        {confirming ? (
          <Button disabled={busy || !valid} margin={false} onClick={send}>
            {busy
              ? t('store:refund.working')
              : t('store:refund.confirm', { amount: money(amount) })}
          </Button>
        ) : (
          <Button
            buttonStyle="secondary"
            disabled={!valid}
            margin={false}
            onClick={() => setConfirming(true)}
          >
            {t('store:refund.start')}
          </Button>
        )}
      </div>
    </div>
  )
}
