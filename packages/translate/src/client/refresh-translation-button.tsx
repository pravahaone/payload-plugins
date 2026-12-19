'use client'

import { useState } from 'react'

import {
  Button,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useLocale,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import { hasDrafts } from '../has-drafts'
import type {
  TranslateTranslationKeys,
  TranslateTranslations,
} from '../translations'
import { getSourceLocaleCode } from './get-source-locale-code'

type State = 'confirming' | 'draft' | 'failed' | 'idle' | 'live' | 'sending'

/**
 * The sidebar's "Re-translate from …" button, in a locale other than the
 * document's source locale, which asks for the locale to be translated anew
 * from the source. Offered to whoever may save the document, where the app
 * has a provider (the field's `admin.custom.available`). Where the document
 * keeps drafts the translation arrives as a draft; where it does not the
 * write is live, and the button asks first.
 */
export function RefreshTranslationButton({
  field,
}: {
  field?: { admin?: { custom?: { available?: boolean } } }
}) {
  const { i18n, t } = useTranslation<
    TranslateTranslations,
    TranslateTranslationKeys
  >()
  const locale = useLocale()
  const { config } = useConfig()
  const { collectionSlug, docPermissions, globalSlug, id } = useDocumentInfo()
  const [state, setState] = useState<State>('idle')

  const localization = config.localization || undefined
  const stored = useFormFields(([fields]) => fields?.sourceLocale?.value)
  const sourceLocale = getSourceLocaleCode(localization, stored)
  const getLocaleLabel = (code: string | undefined) => {
    const label = localization?.locales.find(
      (candidate) => candidate.code === code,
    )?.label
    return typeof label === 'string' ? label : (code ?? '')
  }
  const entity = collectionSlug
    ? config.collections.find(
        (collection) => collection.slug === collectionSlug,
      )
    : config.globals.find((global) => global.slug === globalSlug)
  const drafts = hasDrafts(entity)

  if (
    !field?.admin?.custom?.available ||
    !locale ||
    locale.code === sourceLocale ||
    !docPermissions?.update ||
    (collectionSlug && !id)
  ) {
    return null
  }

  const ask = async () => {
    setState('sending')
    try {
      const response = await requests.post(
        formatAdminURL({
          apiRoute: config.routes.api,
          path: '/translate/refresh',
          serverURL: config.serverURL,
        }),
        {
          body: JSON.stringify({
            id,
            kind: collectionSlug ? 'collection' : 'global',
            locale: locale.code,
            slug: collectionSlug ?? globalSlug,
          }),
          headers: {
            'Accept-Language': i18n.language,
            'Content-Type': 'application/json',
          },
        },
      )
      if (!response.ok) throw new Error(String(response.status))
      const answer = (await response.json()) as { draft?: boolean }
      setState(answer.draft ? 'draft' : 'live')
    } catch {
      setState('failed')
    }
  }

  const values = {
    locale: getLocaleLabel(locale.code),
    source: getLocaleLabel(sourceLocale),
  }
  return (
    <div style={{ marginBottom: '1rem' }}>
      {state === 'confirming' ? (
        <>
          <p style={{ fontSize: 13, margin: '0 0 0.5rem' }}>
            {t('translate:refreshLive', values)}
          </p>
          <Button
            buttonStyle="primary"
            onClick={() => void ask()}
            size="medium"
          >
            {t('translate:refreshConfirm')}
          </Button>{' '}
          <Button
            buttonStyle="secondary"
            onClick={() => setState('idle')}
            size="medium"
          >
            {t('general:cancel')}
          </Button>
        </>
      ) : state === 'draft' || state === 'live' || state === 'failed' ? (
        <p role="status" style={{ fontSize: 13, margin: 0 }}>
          {t(
            state === 'draft'
              ? 'translate:refreshQueuedDraft'
              : state === 'live'
                ? 'translate:refreshQueuedLive'
                : 'translate:refreshFailed',
            values,
          )}
        </p>
      ) : (
        <Button
          buttonStyle="secondary"
          disabled={state === 'sending'}
          onClick={() => (drafts ? void ask() : setState('confirming'))}
          size="medium"
        >
          {t('translate:refresh', values)}
        </Button>
      )}
    </div>
  )
}
