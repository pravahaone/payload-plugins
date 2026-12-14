'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'

import { Button, useConfig, useForm, useTranslation } from '@payloadcms/ui'
import { formatDate } from '@payloadcms/ui/shared'
import type { UIFieldClientProps } from 'payload'

import { formatAddressLine } from '../../address-maps'
import {
  validateAddress,
  type AddressInput,
  type GoogleAddressOptions,
} from '../../react/address/validate'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'
import { siblingPath } from './sibling-path'

type RowAddressData = {
  addressValidationCheckedAt?: string
  addressValidationStatus?: 'confirmed' | 'needs-review'
  city?: string
  country?: string
  dependentLocality?: string
  state?: string
  streetAddress?: string
  postalCode?: string
}

const labelStyle: React.CSSProperties = {
  color: 'var(--color-text)',
  display: 'block',
  fontSize: '0.85rem',
  fontWeight: 600,
  marginBottom: '0.3rem',
}

const subscribeNothing = () => () => {}

const noteStyle: React.CSSProperties = {
  color: 'var(--color-text-secondary)',
  fontSize: '0.8rem',
  marginTop: '0.3rem',
}

/** The validate action below an address's fields, with the options the site gave its adapter. */
export function AddressValidationField({
  apiKey,
  path,
  uspsCass,
}: UIFieldClientProps & GoogleAddressOptions) {
  const { i18n, t } = useTranslation<
    FieldsTranslations,
    FieldsTranslationKeys
  >()
  const { config } = useConfig()
  const { dispatchFields, getSiblingData } = useForm()
  // The check's time is written in the browser, on the reader's clock, as
  // the panel writes a document's own times; the server's is no one's.
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )

  const [message, setMessage] = useState<null | string>(null)
  const [suggested, setSuggested] = useState<AddressInput | null>(null)
  // Seed the display from whatever is already stored via a lazy initializer
  // (runs once, during the initial render) rather than a mount effect,
  // which would call `setState` synchronously inside an effect body for the
  // same one-time read. `getSiblingData` is an imperative read, not a
  // subscription, so this intentionally never re-runs when other fields
  // change. Every later update comes from this component's own local
  // state, set alongside the `dispatchFields` calls that persist it (see
  // `stamp`), not from re-reading form context, which Payload documents as
  // possibly outdated for reactive display.
  const [known, setKnown] = useState<{
    checkedAt?: string
    status?: 'confirmed' | 'needs-review'
  }>(() => {
    const row = getSiblingData(path) as RowAddressData
    return row.addressValidationStatus
      ? {
          checkedAt: row.addressValidationCheckedAt,
          status: row.addressValidationStatus,
        }
      : {}
  })

  const stamp = (status: 'confirmed' | 'needs-review') => {
    const checkedAt = new Date().toISOString()
    dispatchFields({
      path: siblingPath(path, 'addressValidationStatus'),
      type: 'UPDATE',
      value: status,
    })
    dispatchFields({
      path: siblingPath(path, 'addressValidationCheckedAt'),
      type: 'UPDATE',
      value: checkedAt,
    })
    setKnown({ checkedAt, status })
  }

  // The row's address asked of the validation service; what it answers
  // is stamped on the row and said beside the button. React's transition
  // holds the pending state, so the action needs no provider from the panel.
  const [checking, startChecking] = useTransition()

  const handleValidate = () => {
    const row = getSiblingData(path) as RowAddressData
    setMessage(null)
    setSuggested(null)
    startChecking(async () => {
      try {
        const result = await validateAddress(
          {
            city: row.city || '',
            country: row.country || '',
            dependentLocality: row.dependentLocality || '',
            state: row.state || '',
            streetAddress: row.streetAddress || '',
            postalCode: row.postalCode || '',
          },
          { apiKey, uspsCass },
        )
        if (result.status === 'confirmed') {
          stamp('confirmed')
          setMessage(t('payload-fields:addressConfirmed'))
        } else if (result.status === 'needs-confirmation') {
          stamp('needs-review')
          setSuggested(result.suggested)
          setMessage(
            result.unconfirmedComponentTypes.length > 0
              ? t('payload-fields:addressUnconfirmed', {
                  parts: result.unconfirmedComponentTypes.join(', '),
                })
              : t('payload-fields:addressPartsUnconfirmed'),
          )
        } else {
          setMessage(t('payload-fields:addressCouldNotCheck'))
        }
      } catch {
        setMessage(t('payload-fields:addressCouldNotCheck'))
      }
    })
  }

  const applySuggested = () => {
    if (!suggested) return
    dispatchFields({
      path: siblingPath(path, 'streetAddress'),
      type: 'UPDATE',
      value: suggested.streetAddress,
    })
    dispatchFields({
      path: siblingPath(path, 'dependentLocality'),
      type: 'UPDATE',
      value: suggested.dependentLocality ?? '',
    })
    dispatchFields({
      path: siblingPath(path, 'city'),
      type: 'UPDATE',
      value: suggested.city,
    })
    dispatchFields({
      path: siblingPath(path, 'state'),
      type: 'UPDATE',
      value: suggested.state,
    })
    dispatchFields({
      path: siblingPath(path, 'postalCode'),
      type: 'UPDATE',
      value: suggested.postalCode,
    })
    dispatchFields({
      path: siblingPath(path, 'country'),
      type: 'UPDATE',
      value: suggested.country,
    })
    stamp('confirmed')
    setSuggested(null)
    setMessage(t('payload-fields:addressApplied'))
  }

  // Without a key there is nothing to ask; the fields above still save.
  if (!apiKey) return null

  return (
    <div style={{ marginBottom: '1rem' }}>
      <label style={labelStyle}>
        {t('payload-fields:addressValidationLabel')}
      </label>
      <Button
        buttonStyle="secondary"
        disabled={checking}
        margin={false}
        onClick={handleValidate}
        size="medium"
      >
        {checking
          ? t('payload-fields:addressChecking')
          : t('payload-fields:addressValidate')}
      </Button>

      {known.status && (
        <p style={noteStyle}>
          {known.status === 'confirmed'
            ? t('payload-fields:addressConfirmedTag')
            : t('payload-fields:addressNeedsReviewTag')}
          {known.checkedAt &&
            hydrated &&
            t('payload-fields:addressLastChecked', {
              when: formatDate({
                date: known.checkedAt,
                i18n,
                pattern: config.admin.dateFormat,
              }),
            })}
        </p>
      )}

      <div aria-live="polite" role="status">
        {message && <p style={noteStyle}>{message}</p>}
      </div>

      {suggested && (
        <div style={{ marginTop: '0.4rem' }}>
          <p style={noteStyle}>
            {t('payload-fields:addressSuggests', {
              address: `${formatAddressLine(suggested)} (${suggested.country})`,
            })}
          </p>
          <Button buttonStyle="link" margin={false} onClick={applySuggested}>
            {t('payload-fields:addressApply')}
          </Button>
        </div>
      )}

      <p style={noteStyle}>{t('payload-fields:addressValidationHint')}</p>
    </div>
  )
}
