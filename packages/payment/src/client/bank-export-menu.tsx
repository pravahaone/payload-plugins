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
  toast,
  useRouter,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import { getFormErrorMessage, FormRefusal } from '@pravahaone/shared'

import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import type {
  PaymentTranslationKeys,
  PaymentTranslations,
} from '../translations'

/**
 * A bank profile as the drawer offers it: the key the import takes, and its
 * name.
 */
export type BankProfileOption = { key: string; label: string }

/**
 * "Read a bank export", in the payments inbox's list menu: a drawer that
 * takes the bank and the file and posts the file's text to the inbox's
 * import, then says what it recorded and reloads the list. Nothing is kept
 * but the payments, each stamped with whoever read the export. Shaped as the
 * import-export plugin's list-menu item: a toggler styled as a menu entry,
 * and a drawer of its own.
 */
export function BankExportMenu({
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
  // The file's text is posted to the inbox's import; what it recorded is a
  // toast, as Payload's plugins report theirs, and the list is read again.
  // The pending state is React's transition, as Payload's own plugins keep
  // theirs: the panel asks the app for no query client.
  const [reading, startReading] = useTransition()
  const importBankExport = () => {
    if (!file || !profile || reading) return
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
          unreadable?: number
        }
        if (!response.ok) {
          throw new FormRefusal(
            parseErrorResponse({ body: data }).nonFieldErrors[0]?.message ||
              t('payment:inbox.readFailed'),
          )
        }
        const recorded = t('payment:inbox.readResult', {
          created: data.created?.length ?? 0,
          duplicates: data.duplicates ?? 0,
          unrecognized: data.unrecognized ?? 0,
          unreadable: data.unreadable ?? 0,
        })
        const applied = data.applied?.length ?? 0
        toast.success(
          applied > 0
            ? `${recorded} ${t('payment:inbox.readApplied', { applied })}`
            : recorded,
        )
        setFile(null)
        setInputKey((key) => key + 1)
        router.refresh()
      } catch (caught) {
        toast.error(getFormErrorMessage(caught, t('payment:inbox.readFailed')))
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
                }}
                type="file"
              />
            </label>
            <div>
              <Button
                disabled={!file || !profile || reading}
                onClick={importBankExport}
              >
                {reading ? t('payment:inbox.reading') : t('payment:inbox.read')}
              </Button>
            </div>
          </div>
        </Gutter>
      </Drawer>
    </>
  )
}
