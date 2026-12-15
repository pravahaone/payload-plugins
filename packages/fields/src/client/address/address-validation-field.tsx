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
} from '../../react/address/validate-address'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'
import { buildSiblingPath } from './build-sibling-path'
import { setAddressVerdict, type AddressVerdict } from './set-address-verdict'

type RowAddressData = {
  addressValidationCheckedAt?: string
  addressValidationStatus?: AddressVerdict
  country?: string
  dependentLocality?: string
  locality?: string
  region?: string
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

/**
 * The staff "Validate address" action below an address's fields
 * (`googleAddressValidation`'s `check`), with the app's Google options. It
 * runs in the browser, not in a save hook, since the key is restricted to
 * HTTP referrers, which a server call does not carry. It runs when clicked,
 * never stops a save, and records its verdict in the two hidden columns
 * beside the address.
 */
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
  // The check's time shows only once hydrated: it is formatted on the
  // reader's clock, which the server's render does not know.
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )

  const [message, setMessage] = useState<null | string>(null)
  const [suggested, setSuggested] = useState<AddressInput | null>(null)
  // The stored verdict, read once by a lazy initializer rather than a mount
  // effect, which would call `setState` inside the effect. Later updates
  // come from `setVerdict`, beside the `dispatchFields` calls that store
  // them, not from the form's context, which Payload documents as possibly
  // outdated for a reactive display.
  const [known, setKnown] = useState<{
    checkedAt?: string
    status?: AddressVerdict
  }>(() => {
    const row = getSiblingData(path) as RowAddressData
    return row.addressValidationStatus
      ? {
          checkedAt: row.addressValidationCheckedAt,
          status: row.addressValidationStatus,
        }
      : {}
  })

  const setVerdict = (status: AddressVerdict) => {
    const checkedAt = setAddressVerdict({ dispatchFields, path, status })
    setKnown({ checkedAt, status })
  }

  // React's transition holds the pending state of the check, so the action
  // needs no provider from the admin panel.
  const [checking, startChecking] = useTransition()

  const handleValidate = () => {
    const row = getSiblingData(path) as RowAddressData
    setMessage(null)
    setSuggested(null)
    startChecking(async () => {
      try {
        const result = await validateAddress(
          {
            country: row.country || '',
            dependentLocality: row.dependentLocality || '',
            locality: row.locality || '',
            region: row.region || '',
            streetAddress: row.streetAddress || '',
            postalCode: row.postalCode || '',
          },
          { apiKey, uspsCass },
        )
        if (result.status === 'confirmed') {
          setVerdict('confirmed')
          setMessage(t('payload-fields:addressConfirmed'))
        } else if (result.status === 'needs-confirmation') {
          setVerdict('needs-review')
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
      path: buildSiblingPath(path, 'streetAddress'),
      type: 'UPDATE',
      value: suggested.streetAddress,
    })
    dispatchFields({
      path: buildSiblingPath(path, 'dependentLocality'),
      type: 'UPDATE',
      value: suggested.dependentLocality ?? '',
    })
    dispatchFields({
      path: buildSiblingPath(path, 'locality'),
      type: 'UPDATE',
      value: suggested.locality,
    })
    dispatchFields({
      path: buildSiblingPath(path, 'region'),
      type: 'UPDATE',
      value: suggested.region,
    })
    dispatchFields({
      path: buildSiblingPath(path, 'postalCode'),
      type: 'UPDATE',
      value: suggested.postalCode,
    })
    dispatchFields({
      path: buildSiblingPath(path, 'country'),
      type: 'UPDATE',
      value: suggested.country,
    })
    setVerdict('confirmed')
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
