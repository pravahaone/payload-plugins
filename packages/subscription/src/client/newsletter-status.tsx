'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  TextInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useLocale,
  usePayloadAPI,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import {
  formError,
  FormRefusal,
  formattingLocale,
  siteCountryOf,
} from '@pravahaone/shared'

import { ISSUES_SLUG } from '../slugs'
import type {
  SubscriptionTranslationKeys,
  SubscriptionTranslations,
} from '../translations'

type IssueRow = {
  id: number | string
  kind: string
  reason?: string | null
  recipientCount?: number | null
  sendAt?: string | null
  sentAt?: string | null
  sentCount?: number | null
  status: string
}

type Preview = {
  estimated: boolean
  published: boolean
  recipients: number
  tags: number
}

/** An action on a document's issues, as the panel asks the server for it. */
type Step =
  | { issueId: number | string; kind: 'cancel' | 'resume' }
  | { kind: 'preview' }
  | { kind: 'resend'; reason: string }
  | { kind: 'show' | 'test' }

/** What each action says when it fails with no word of the server's. */
const FAILED_KEYS = {
  cancel: 'subscription:status.couldNotCancel',
  preview: 'subscription:status.couldNotLookUp',
  resume: 'subscription:status.couldNotResume',
  resend: 'subscription:status.couldNotSendAgain',
  show: 'subscription:status.couldNotTest',
  test: 'subscription:status.couldNotTest',
} as const satisfies Record<Step['kind'], SubscriptionTranslationKeys>

const muted: React.CSSProperties = { color: 'var(--color-text-secondary)' }
const row: React.CSSProperties = { marginBottom: '0.5rem' }

/** A moment on the browser's clock, in the panel's language in the site's country. */
const when = (iso: string | null | undefined, locale: string): string =>
  iso ? new Date(iso).toLocaleString(locale) : ''

/**
 * The newest issues sent from a document, read with Payload's own hook and
 * read again on `reload`; none when they cannot be read, nothing while
 * they are first read or when they are not to be read at all.
 */
const useIssues = (
  from: null | { collectionSlug: string; id: number | string; url: string },
) => {
  const query = {
    depth: 0,
    limit: 20,
    sort: '-createdAt',
    where: {
      'source.relationTo': { equals: from?.collectionSlug },
      'source.value': { equals: String(from?.id) },
    },
  }
  const [{ data, isLoading }, { setParams }] = usePayloadAPI(from?.url ?? '', {
    initialParams: query,
  })
  return {
    issues: from
      ? ((data as { docs?: IssueRow[] } | undefined)?.docs ??
        (isLoading ? null : []))
      : null,
    reload: () => setParams({ ...query, cacheBust: Date.now() }),
  }
}

/**
 * What the newsletter has done, and will do, with this document: the issue
 * waiting behind the cancel window (with a way to cancel it), the issues
 * sent (a failed one with a way to resume it), and the staff action that
 * sends it again, which asks for a reason and confirms the recipient count
 * first, and a preview of the mail and a test sent to the staff member's
 * own address. Resume, Send again, the preview and the test are offered
 * only when `mayResend`; without
 * `mayRead` it says only how the send works, since the issues are not
 * readable. Reads the issues that name this document; the document itself
 * only carries the first-publish stamp.
 */
export function NewsletterStatus({
  mayRead,
  mayResend,
}: {
  mayRead: boolean
  mayResend: boolean
}) {
  const { i18n, t } = useTranslation<
    SubscriptionTranslations,
    SubscriptionTranslationKeys
  >()
  const { config } = useConfig()
  const locale = formattingLocale(i18n.language, siteCountryOf({ config }))
  const { collectionSlug, id } = useDocumentInfo()
  const contentLocale = useLocale()?.code
  const api = (path: `/${string}`) =>
    formatAdminURL({ apiRoute: config.routes.api, path })
  const headers = {
    'Accept-Language': i18n.language,
    'Content-Type': 'application/json',
  }
  const status = useFormFields(
    ([fields]) => fields?._status?.value as string | undefined,
  )
  // As the first-publish stamp decides: off, or the site only, mails nobody.
  const mails = useFormFields(
    ([fields]) =>
      fields?.['newsletter.sendOnPublish']?.value !== false &&
      fields?.['newsletter.visibility']?.value !== 'web',
  )
  const { issues, reload: load } = useIssues(
    mayRead && id && collectionSlug
      ? { collectionSlug, id, url: api(`/${ISSUES_SLUG}`) }
      : null,
  )
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState<Preview | null>(null)
  // The mail as the test sends it, shown in the panel.
  const [shown, setShown] = useState<null | string>(null)

  // One action at a time on the document's issues: a scheduled one
  // cancelled, a failed one resumed, who a send again would reach looked
  // up, or the send again scheduled. What the server refused is said as it
  // said it. The pending state is React's transition, as Payload's own
  // plugins keep theirs: the panel asks its site for no query client.
  const [busy, startActing] = useTransition()
  const [outcome, setOutcome] = useState<{
    failure?: unknown
    kind: Step['kind']
    note?: string
  } | null>(null)
  const act = (step: Step) => {
    setOutcome(null)
    startActing(async () => {
      try {
        const response =
          step.kind === 'cancel' || step.kind === 'resume'
            ? await requests.post(
                api(`/${ISSUES_SLUG}/${String(step.issueId)}/${step.kind}`),
                { headers },
              )
            : step.kind === 'show' || step.kind === 'test'
              ? await requests.post(api(`/${ISSUES_SLUG}/test`), {
                  body: JSON.stringify({
                    collection: collectionSlug,
                    id,
                    locale: contentLocale,
                    preview: step.kind === 'show',
                  }),
                  headers,
                })
              : await requests.post(api(`/${ISSUES_SLUG}/${step.kind}`), {
                  body: JSON.stringify({
                    collection: collectionSlug,
                    id,
                    ...(step.kind === 'resend' ? { reason: step.reason } : {}),
                  }),
                  headers,
                })
        const data = (await response.json().catch(() => ({}))) as Preview & {
          html?: string
          sendAt?: string
        }
        if (!response.ok) {
          throw new FormRefusal(
            parseErrorResponse({ body: data }).nonFieldErrors[0]?.message ||
              t(FAILED_KEYS[step.kind]),
          )
        }
        if (step.kind === 'preview') {
          setAsking(data)
          return
        }
        if (step.kind === 'show') {
          setShown(data.html ?? '')
          return
        }
        if (step.kind === 'test') {
          setOutcome({ kind: 'test', note: t('subscription:status.testSent') })
          return
        }
        if (step.kind === 'resend') {
          setAsking(null)
          setReason('')
        }
        setOutcome({
          kind: step.kind,
          note:
            step.kind === 'cancel'
              ? t('subscription:status.cancelled')
              : step.kind === 'resume'
                ? t('subscription:status.resumed')
                : t('subscription:status.scheduled', {
                    when: when(data.sendAt, locale),
                  }),
        })
        load()
      } catch (failure) {
        setOutcome({ failure, kind: step.kind })
      }
    })
  }
  const note =
    outcome && 'failure' in outcome
      ? formError(outcome.failure, t(FAILED_KEYS[outcome.kind]))
      : (outcome?.note ?? null)

  if (!id || !collectionSlug) return null

  const scheduled =
    issues?.filter((issue) => issue.status === 'scheduled') ?? []
  const past = issues?.filter((issue) => issue.status !== 'scheduled') ?? []

  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
        {t('subscription:status.heading')}
      </div>

      {mayRead && issues === null ? (
        <div style={muted}>{t('subscription:status.loading')}</div>
      ) : null}

      {scheduled.map((issue) => (
        <div key={String(issue.id)} style={row}>
          {t('subscription:status.mailsAt', {
            again:
              issue.kind === 'resend' ? t('subscription:status.sentAgain') : '',
            when: when(issue.sendAt, locale),
          })}{' '}
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() => act({ issueId: issue.id, kind: 'cancel' })}
            size="medium"
          >
            {t('general:cancel')}
          </Button>
        </div>
      ))}

      {past.map((issue) => (
        <div key={String(issue.id)} style={{ ...row, ...muted }}>
          {t(
            issue.status === 'sent'
              ? 'subscription:status.sent'
              : issue.status !== 'sending'
                ? 'subscription:status.failedAfter'
                : issue.recipientCount == null
                  ? 'subscription:status.counting'
                  : 'subscription:status.sending',
            {
              recipients: issue.recipientCount ?? 0,
              sent: issue.sentCount ?? 0,
              when: when(issue.sentAt, locale),
            },
          )}
          {issue.kind === 'resend' && issue.reason
            ? t('subscription:status.sentAgainReason', { reason: issue.reason })
            : ''}
          {mayResend && issue.status === 'failed' ? (
            <>
              {' '}
              <Button
                buttonStyle="secondary"
                disabled={busy}
                margin={false}
                onClick={() => act({ issueId: issue.id, kind: 'resume' })}
                size="medium"
              >
                {t('subscription:status.resume')}
              </Button>
            </>
          ) : null}
        </div>
      ))}

      {!mayRead || issues?.length === 0 ? (
        <div style={{ ...row, ...muted }}>
          {mayRead && status === 'published'
            ? t('subscription:status.nothingSent')
            : mails
              ? t('subscription:status.mailsOnce')
              : t('subscription:status.mailsNever')}
        </div>
      ) : null}

      {mayResend && status === 'published' && scheduled.length === 0 ? (
        asking ? (
          <div style={row}>
            <div style={{ marginBottom: '0.5rem' }}>
              {asking.recipients === 0
                ? t('subscription:status.nobodySubscribed')
                : asking.estimated
                  ? t('subscription:status.sendAgainToUpTo', {
                      count: asking.recipients,
                    })
                  : asking.recipients === 1
                    ? t('subscription:status.sendAgainToOne')
                    : t('subscription:status.sendAgainTo', {
                        count: asking.recipients,
                      })}
            </div>
            <TextInput
              label={t('subscription:status.reasonPlaceholder')}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setReason(event.target.value)
              }
              path="resendReason"
              value={reason}
            />
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <Button
                disabled={busy || asking.recipients === 0 || !reason.trim()}
                margin={false}
                onClick={() => act({ kind: 'resend', reason })}
                size="medium"
              >
                {t('subscription:status.sendAgain')}
              </Button>
              <Button
                buttonStyle="secondary"
                disabled={busy}
                margin={false}
                onClick={() => setAsking(null)}
                size="medium"
              >
                {t('subscription:status.keepAsIs')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() => act({ kind: 'preview' })}
            size="medium"
          >
            {t('subscription:status.sendAgainAsk')}
          </Button>
        )
      ) : null}

      {mayResend ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem',
            marginTop: '0.5rem',
          }}
        >
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() =>
              shown === null ? act({ kind: 'show' }) : setShown(null)
            }
            size="medium"
          >
            {shown === null
              ? t('subscription:status.previewMail')
              : t('subscription:status.closePreview')}
          </Button>
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() => act({ kind: 'test' })}
            size="medium"
          >
            {t('subscription:status.sendTest')}
          </Button>
        </div>
      ) : null}

      {shown !== null ? (
        <iframe
          // No scripts and no same-origin rights: the mail is only shown.
          sandbox=""
          srcDoc={shown}
          style={{
            border: '1px solid var(--theme-elevation-150)',
            height: '32rem',
            marginTop: '0.5rem',
            width: '100%',
          }}
          title={t('subscription:status.previewMail')}
        />
      ) : null}

      {note ? (
        <div style={{ ...muted, marginTop: '0.5rem' }}>{note}</div>
      ) : null}
    </div>
  )
}
