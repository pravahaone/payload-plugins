'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  Drawer,
  DrawerToggler,
  Gutter,
  SelectInput,
  useConfig,
  useDrawerSlug,
  useRouter,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import { formError, FormRefusal } from '@pravahaone/shared'

import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import type {
  PaymentTranslationKeys,
  PaymentTranslations,
} from '../translations'
import { refusalOf } from './refusal'

/** A bank profile as the drawer offers it: the key the import takes, and its name. */
export type BankProfileOption = { key: string; label: string }

/**
 * "Read a bank export", in the payments inbox's list menu: a drawer that
 * takes the bank and the file and posts the file's text to the inbox's
 * import, then says what it recorded and reloads the list. Nothing is kept
 * but the rows, each stamped with whoever read the export. Shaped as the
 * import-export plugin's list-menu item: a toggler styled as a menu entry,
 * and a drawer of its own.
 */
export function ReadBankExport({
  profiles,
}: {
  profiles: readonly BankProfileOption[]
}) {
  const { i18n, t } = useTranslation<
    PaymentTranslations,
    PaymentTranslationKeys
  >()
  const { config } = useConfig()
  const router = useRouter()
  const slug = useDrawerSlug('read-bank-export')
  const [profile, setProfile] = useState(profiles[0]?.key ?? '')
  const [file, setFile] = useState<File | null>(null)
  // A file input keeps its file until it is drawn again.
  const [inputKey, setInputKey] = useState(0)
  // The file's text posted to the inbox's import; what it recorded is
  // said, and the list is read again. The pending state is React's
  // transition, as Payload's own plugins keep theirs: the panel asks its
  // site for no query client.
  const [reading, startReading] = useTransition()
  const [result, setResult] = useState<null | string>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const error = formError(failure, t('payment:inbox.readFailed'))
  const read = () => {
    if (!file || !profile || reading) return
    setResult(null)
    setFailure(null)
    startReading(async () => {
      try {
        const response = await requests.post(
          formatAdminURL({
            apiRoute: config.routes.api,
            path: `/${INCOMING_PAYMENTS_SLUG}/import`,
            serverURL: config.serverURL,
          }),
          {
            body: JSON.stringify({ csv: await file.text(), profile }),
            headers: {
              'Accept-Language': i18n.language,
              'Content-Type': 'application/json',
            },
          },
        )
        const data = (await response.json().catch(() => ({}))) as {
          applied?: unknown[]
          created?: unknown[]
          duplicates?: number
          unrecognized?: number
        }
        if (!response.ok) {
          throw new FormRefusal(
            refusalOf(data) ?? t('payment:inbox.readFailed'),
          )
        }
        const recorded = t('payment:inbox.readResult', {
          created: data.created?.length ?? 0,
          duplicates: data.duplicates ?? 0,
          unrecognized: data.unrecognized ?? 0,
        })
        const applied = data.applied?.length ?? 0
        setResult(
          applied > 0
            ? `${recorded} ${t('payment:inbox.readApplied', { applied })}`
            : recorded,
        )
        setFile(null)
        setInputKey((key) => key + 1)
        router.refresh()
      } catch (caught) {
        setFailure(caught)
      }
    })
  }

  return (
    <>
      <DrawerToggler
        aria-label={t('payment:inbox.readExport')}
        className="popup-button-list__button"
        role="menuitem"
        slug={slug}
        tabIndex={-1}
      >
        <span className="popup-button-list__label">
          {t('payment:inbox.readExport')}
        </span>
      </DrawerToggler>
      <Drawer slug={slug} title={t('payment:inbox.readExport')}>
        <Gutter>
          <div
            style={{
              display: 'grid',
              gap: '1rem',
              maxWidth: '36rem',
              paddingBlock: '1.5rem',
            }}
          >
            <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>
              {t('payment:inbox.exportIntro')}
            </p>
            {profiles.length > 1 ? (
              <SelectInput
                label={t('payment:inbox.profile')}
                name="profile"
                onChange={(option) => {
                  const value = Array.isArray(option) ? option[0] : option
                  setProfile(
                    typeof value?.value === 'string' ? value.value : '',
                  )
                }}
                options={profiles.map(({ key, label }) => ({
                  label,
                  value: key,
                }))}
                path="profile"
                value={profile}
              />
            ) : null}
            <label style={{ display: 'grid', gap: '0.5rem' }}>
              <span style={{ fontWeight: 600 }}>
                {t('payment:inbox.exportFile')}
              </span>
              <input
                accept=".csv,text/csv"
                key={inputKey}
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null)
                  setResult(null)
                  setFailure(null)
                }}
                type="file"
              />
            </label>
            <div>
              <Button disabled={!file || !profile || reading} onClick={read}>
                {reading ? t('payment:inbox.reading') : t('payment:inbox.read')}
              </Button>
            </div>
            <div aria-live="polite" role="status">
              {result ? <p style={{ margin: 0 }}>{result}</p> : null}
              {error ? (
                <p style={{ color: 'var(--color-text-danger)', margin: 0 }}>
                  {error}
                </p>
              ) : null}
            </div>
          </div>
        </Gutter>
      </Drawer>
    </>
  )
}
