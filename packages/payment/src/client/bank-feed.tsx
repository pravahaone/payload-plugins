'use client'

import { useEffect, useState, useSyncExternalStore, useTransition } from 'react'
// The file, not `pure`: the package maps no exports, and Node's ESM loader
// imports no directory.
import { loadStripe } from '@stripe/stripe-js/pure/index.mjs'

import {
  Button,
  Drawer,
  DrawerToggler,
  Gutter,
  useAuth,
  useConfig,
  useDrawerSlug,
  usePayloadAPI,
  useRouter,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import {
  browserZone,
  formatDateTime,
  formError,
  FormRefusal,
  readerZone,
} from '@pravahaone/shared'

import type { BankFeedAccount, BankFeedLink } from '../feed/bank-feed'
import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import type {
  PaymentTranslationKeys,
  PaymentTranslations,
} from '../translations'
import { refusalOf } from './refusal'

const noSubscription = () => () => {}

/**
 * Returns the time zone the admin reads their own actions in: their
 * account's, from the user Payload's admin holds, else the browser's once
 * hydrated, else the app's default (`site`). It needs no query client, which
 * an app need not have.
 */
const useAdminZone = (site?: null | string): string => {
  const { user } = useAuth<{ timezone?: null | string }>()
  // Hydrated: the browser's zone only after, so the server's render matches.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  )
  return readerZone({
    account: user?.timezone,
    browser: hydrated ? browserZone() : null,
    site,
  })
}

type Accounts = { accounts: BankFeedAccount[]; mayLink: boolean }

/** Returns the inbox's bank-feed requests, in the panel's language. */
const useFeedRequests = () => {
  const { i18n } = useTranslation<PaymentTranslations, PaymentTranslationKeys>()
  const { config } = useConfig()
  const url = (path: string) =>
    formatAdminURL({
      apiRoute: config.routes.api,
      path: `/${INCOMING_PAYMENTS_SLUG}/bank-feed${path}`,
      serverURL: config.serverURL,
    })
  const call = async <T,>(
    method: 'get' | 'post',
    path: string,
    fallback: string,
  ): Promise<T> => {
    const response = await requests[method](url(path), {
      headers: {
        'Accept-Language': i18n.language,
        'Content-Type': 'application/json',
      },
    })
    const body = (await response.json().catch(() => ({}))) as unknown
    if (!response.ok) throw new FormRefusal(refusalOf(body) ?? fallback)
    return body as T
  }
  return call
}

/**
 * The window event sent when an account is linked, so each reader of the
 * accounts reads them again.
 */
const ACCOUNTS_CHANGED = 'payload-payment:bank-feed-accounts'

/**
 * Returns the feed's accounts, read with Payload's own hook, and read again
 * when the menu links one, for the menu and the notice above the list alike:
 * what was read, or what the server refused instead.
 */
const useAccounts = () => {
  const { config } = useConfig()
  const [{ data, isError }, { setParams }] = usePayloadAPI(
    formatAdminURL({
      apiRoute: config.routes.api,
      path: `/${INCOMING_PAYMENTS_SLUG}/bank-feed`,
      serverURL: config.serverURL,
    }),
  )
  useEffect(() => {
    const reload = () => setParams({ cacheBust: Date.now() })
    window.addEventListener(ACCOUNTS_CHANGED, reload)
    return () => window.removeEventListener(ACCOUNTS_CHANGED, reload)
  }, [setParams])
  const read = data as Partial<Accounts> | undefined
  return {
    data: !isError && Array.isArray(read?.accounts) ? (read as Accounts) : null,
    refused: isError ? ((data as unknown) ?? {}) : null,
  }
}

/**
 * Returns a function that names an account as a person does: the bank, and
 * its last four digits.
 */
const useAccountName = () => {
  const { t } = useTranslation<PaymentTranslations, PaymentTranslationKeys>()
  return (account: BankFeedAccount) =>
    t('payment:bankFeed.account', {
      institution: account.institution,
      last4: account.last4 ?? '',
    })
}

/**
 * The notice above the inbox's list when the feed is not reading what it
 * should: no account linked, one the bank or Stripe stopped, or a fetch that
 * failed. Nothing when all is well, or while the accounts are read.
 */
export function BankFeedNotice() {
  const { i18n, t } = useTranslation<
    PaymentTranslations,
    PaymentTranslationKeys
  >()
  const { config } = useConfig()
  const zone = useAdminZone(config.admin.timezones?.defaultTimezone)
  const nameOf = useAccountName()
  const { data } = useAccounts()
  if (!data) return null
  const lines: string[] = []
  if (!data.accounts.some((account) => account.status === 'active')) {
    lines.push(t('payment:bankFeed.noneNotice'))
  }
  for (const account of data.accounts) {
    if (account.status !== 'active') {
      lines.push(t('payment:bankFeed.notRead', { account: nameOf(account) }))
    } else if (account.refreshStatus === 'failed' && account.refreshedAt) {
      lines.push(
        t('payment:bankFeed.fetchFailed', {
          account: nameOf(account),
          when: formatDateTime(account.refreshedAt, i18n.language, zone),
        }),
      )
    }
  }
  if (lines.length === 0) return null
  return (
    <div
      role="status"
      style={{
        background: 'var(--color-bg-warning-tertiary)',
        border: '1px solid var(--color-border-warning)',
        borderRadius: 'var(--radius-medium)',
        display: 'grid',
        gap: '0.25rem',
        marginBottom: '1rem',
        padding: '0.75rem 1rem',
      }}
    >
      {lines.map((line) => (
        <p key={line} style={{ margin: 0 }}>
          {line}
        </p>
      ))}
    </div>
  )
}

/**
 * "Bank feed", in the payments inbox's list menu: a drawer with the
 * organization's linked accounts, whether each is read and when it was last
 * fetched from the bank; "Link a bank account", which opens Stripe's own
 * window where the bank's login is given; and "Read it now". Shaped as the
 * export's menu item beside it.
 */
export function BankFeedMenu() {
  const { i18n, t } = useTranslation<
    PaymentTranslations,
    PaymentTranslationKeys
  >()
  const router = useRouter()
  const { config } = useConfig()
  const zone = useAdminZone(config.admin.timezones?.defaultTimezone)
  const nameOf = useAccountName()
  const slug = useDrawerSlug('bank-feed')
  const call = useFeedRequests()
  const accounts = useAccounts()

  // Each action's pending state is React's transition, as Payload's own
  // plugins keep theirs: the menu asks the app for no query client. What
  // the last action came to is said under the buttons.
  const [reading, startReading] = useTransition()
  const [linking, startLinking] = useTransition()
  const [outcome, setOutcome] = useState<{
    failure?: unknown
    notice?: string
  } | null>(null)
  const read = () => {
    setOutcome(null)
    startReading(async () => {
      try {
        await call<{ queued: boolean }>(
          'post',
          '/read',
          t('payment:bankFeed.loadFailed'),
        )
        setOutcome({ notice: t('payment:bankFeed.readQueued') })
        router.refresh()
      } catch (failure) {
        setOutcome({ failure })
      }
    })
  }
  const link = () => {
    setOutcome(null)
    startLinking(async () => {
      try {
        const session = await call<BankFeedLink>(
          'post',
          '/link',
          t('payment:bankFeed.loadFailed'),
        )
        const stripe = await loadStripe(session.publishableKey)
        if (!stripe) throw new FormRefusal(t('payment:bankFeed.loadFailed'))
        const result = await stripe.collectFinancialConnectionsAccounts({
          clientSecret: session.clientSecret,
        })
        if (result.error) throw new FormRefusal(result.error.message ?? '')
        const linked = result.financialConnectionsSession?.accounts.length ?? 0
        if (linked > 0) await call('post', '/read', '')
        setOutcome({
          notice:
            linked > 0
              ? t('payment:bankFeed.linked')
              : t('payment:bankFeed.cancelled'),
        })
      } catch (failure) {
        setOutcome({ failure })
      } finally {
        window.dispatchEvent(new Event(ACCOUNTS_CHANGED))
      }
    })
  }

  const error = accounts.refused
    ? (refusalOf(accounts.refused) ?? t('payment:bankFeed.loadFailed'))
    : outcome && 'failure' in outcome
      ? formError(outcome.failure, t('payment:bankFeed.loadFailed'))
      : null
  const notice = outcome?.notice ?? null
  const status = {
    active: t('payment:bankFeed.statusActive'),
    disconnected: t('payment:bankFeed.statusDisconnected'),
    inactive: t('payment:bankFeed.statusInactive'),
  }

  return (
    <>
      <DrawerToggler
        aria-label={t('payment:bankFeed.menu')}
        className="popup-button-list__button"
        role="menuitem"
        slug={slug}
        tabIndex={-1}
      >
        <span className="popup-button-list__label">
          {t('payment:bankFeed.menu')}
        </span>
      </DrawerToggler>
      <Drawer slug={slug} title={t('payment:bankFeed.menu')}>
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
              {t('payment:bankFeed.intro')}
            </p>
            {accounts.data?.accounts.length === 0 ? (
              <p style={{ margin: 0 }}>{t('payment:bankFeed.none')}</p>
            ) : null}
            {accounts.data?.accounts.length ? (
              <ul style={{ display: 'grid', gap: '0.5rem', margin: 0 }}>
                {accounts.data.accounts.map((account) => (
                  <li key={account.id}>
                    <strong>{nameOf(account)}</strong>
                    {account.name ? ` · ${account.name}` : ''} ·{' '}
                    {status[account.status]}
                    {account.refreshedAt ? (
                      <span
                        style={{
                          color: 'var(--color-text-secondary)',
                          display: 'block',
                        }}
                      >
                        {t('payment:bankFeed.fetchedAt', {
                          when: formatDateTime(
                            account.refreshedAt,
                            i18n.language,
                            zone,
                          ),
                        })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {accounts.data?.mayLink ? (
                <Button disabled={linking} onClick={link}>
                  {linking
                    ? t('payment:bankFeed.linking')
                    : t('payment:bankFeed.link')}
                </Button>
              ) : null}
              <Button buttonStyle="secondary" disabled={reading} onClick={read}>
                {reading
                  ? t('payment:bankFeed.reading')
                  : t('payment:bankFeed.read')}
              </Button>
            </div>
            {accounts.data && !accounts.data.mayLink ? (
              <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>
                {t('payment:bankFeed.mayNotLink')}
              </p>
            ) : null}
            <div aria-live="polite" role="status">
              {notice ? <p style={{ margin: 0 }}>{notice}</p> : null}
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
