'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  CheckboxInput,
  TextareaInput,
  TextInput,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useListDrawer,
  usePayloadAPI,
  useRouter,
  toast,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import type { CollectionSlug } from 'payload'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import {
  getFormErrorMessage,
  FormRefusal,
  getFormattingLocale,
  getSiteCountry,
} from '@pravahaone/shared'

import type { InboxSuggestions } from '../inbox/inbox'
import type { AllocationCandidate } from '../inbox/registry'
import {
  formatAmount,
  parseAmount,
  formatAmountInput,
} from '../lib/format-amount'
import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import type {
  PaymentTranslationKeys,
  PaymentTranslations,
} from '../translations'

type Member = { id: string; label: string }
/**
 * What the panel's last action left the payment as, before the form
 * reloads.
 */
type Outcome = 'allocated' | 'ignored' | 'open'

const getCandidateKey = (candidate: AllocationCandidate) =>
  [
    candidate.target,
    candidate.kind,
    candidate.doc ?? '',
    candidate.entry ?? '',
    candidate.report ?? '',
  ].join(':')

const formatPartLabel = (doc: Record<string, unknown>, titleField?: string) => {
  const title = titleField ? doc[titleField] : undefined
  if (typeof title === 'string' && title) return title
  if (typeof doc.email === 'string' && doc.email) return doc.email
  return String(doc.id)
}

/**
 * The Allocate panel on a payment's edit view in the payments inbox: who the
 * payer is as far as the inbox can tell, what the payment could be, and the
 * actions.
 *
 * A person may choose the member it came from (in Payload's list drawer over
 * the users collection), tick what it was for, split the amount, say whether
 * the payer is remembered, and confirm; or set it aside with a reason, and
 * take it up again. Nothing is allocated without the confirm, and the parts
 * add up to the whole payment before it is offered. A refund is only ever
 * set aside. The endpoints decide; the panel shows their refusals as they
 * are worded. `usersSlug` is the collection the endpoints look the member
 * up in, the plugin's `slugMap.users`; Payload's admin collection where it
 * is not given.
 */
export function AllocatePanel({ usersSlug: given }: { usersSlug?: string }) {
  const { i18n, t } = useTranslation<
    PaymentTranslations,
    PaymentTranslationKeys
  >()
  const { config, getEntityConfig } = useConfig()
  const router = useRouter()
  const { id } = useDocumentInfo()
  const status = useFormFields(
    ([fields]) => fields?.status?.value as string | undefined,
  )
  const kind = useFormFields(
    ([fields]) => fields?.kind?.value as string | undefined,
  )
  const total = useFormFields(
    ([fields]) => (fields?.amount?.value as number | undefined) ?? 0,
  )
  const currency = useFormFields(
    ([fields]) => (fields?.currency?.value as string | undefined) ?? 'usd',
  )
  const ignoredReason = useFormFields(
    ([fields]) => fields?.ignoredReason?.value as string | undefined,
  )

  const usersSlug = given ?? config.admin.user
  const titleField = getEntityConfig({ collectionSlug: usersSlug })?.admin
    ?.useAsTitle
  const apiRoute = config.routes.api
  const serverURL = config.serverURL
  const api = (path: `/${string}`) =>
    formatAdminURL({ apiRoute, path, serverURL })
  const headers = {
    'Accept-Language': i18n.language,
    'Content-Type': 'application/json',
  }
  const money = (amount: number) =>
    formatAmount(
      amount,
      currency,
      getFormattingLocale(i18n.language, getSiteCountry({ config })),
    )

  const [outcome, setOutcome] = useState<null | Outcome>(null)
  const [chosen, setChosen] = useState<Member | null>(null)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [remember, setRemember] = useState(false)
  const [reason, setReason] = useState('')

  const state: Outcome =
    outcome ??
    (status === 'allocated'
      ? 'allocated'
      : status === 'ignored'
        ? 'ignored'
        : 'open')
  const refund = kind === 'refund'
  const offering = Boolean(id) && state === 'open' && !refund

  // What the payment could be, read with Payload's own hook for the payer
  // the inbox read, or for the member chosen instead (`choose`); nothing
  // where the server did not answer well.
  const [
    { data: suggested, isError: notSuggested, isLoading: suggesting },
    { setParams: suggestFor },
  ] = usePayloadAPI(
    offering ? api(`/${INCOMING_PAYMENTS_SLUG}/${String(id)}/suggestions`) : '',
  )
  // A render can come before the hook has begun the read it was given, so
  // what is used is what has the read's shape.
  const suggestions =
    offering &&
    !suggesting &&
    !notSuggested &&
    Array.isArray((suggested as Partial<InboxSuggestions>).candidates)
      ? (suggested as InboxSuggestions)
      : null
  const payerMember = suggestions?.member ?? null
  const choose = (member: Member | null) => {
    setChosen(member)
    suggestFor(member ? { member: member.id } : {})
  }

  // The member the inbox read is named by id; their document says who.
  const [{ data: payerDoc, isError: payerUnread, isLoading: readingPayer }] =
    usePayloadAPI(
      payerMember === null ? '' : api(`/${usersSlug}/${String(payerMember)}`),
      { initialParams: { depth: 0 } },
    )
  const readMember: Member | null =
    payerMember === null ||
    readingPayer ||
    (!payerUnread &&
      String((payerDoc as { id?: unknown }).id) !== String(payerMember))
      ? null
      : {
          id: String(payerMember),
          label: payerUnread
            ? String(payerMember)
            : formatPartLabel(payerDoc as Record<string, unknown>, titleField),
        }

  const [ListDrawer, , { closeDrawer, openDrawer }] = useListDrawer({
    collectionSlugs: [usersSlug as CollectionSlug],
  })

  // An action posted to the payment; what it came to is a toast, as
  // Payload's plugins report theirs, and the document is read again. One of
  // the panel's actions runs at a time: reopen, set aside, allocate. The
  // pending state is React's transition, as Payload's own plugins keep
  // theirs: the panel asks the app for no query client.
  const [busy, startSending] = useTransition()

  if (!id) return null

  const act = (
    path: `/${string}`,
    body: unknown,
    next: Outcome,
    done: string,
  ) => {
    if (busy) return
    startSending(async () => {
      try {
        const response = await requests.post(api(path), {
          body: JSON.stringify(body),
          headers,
        })
        if (!response.ok) {
          const data: unknown = await response.json().catch(() => null)
          throw new FormRefusal(
            parseErrorResponse({ body: data }).nonFieldErrors[0]?.message ||
              t('payment:inbox.failed'),
          )
        }
        toast.success(done)
        setOutcome(next)
        setPicked({})
        setReason('')
        router.refresh()
      } catch (caught) {
        toast.error(getFormErrorMessage(caught, t('payment:inbox.failed')))
      }
    })
  }

  const box: React.CSSProperties = {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-medium)',
    display: 'grid',
    gap: '1rem',
    marginBottom: '1.5rem',
    padding: '1rem',
  }
  const muted: React.CSSProperties = {
    color: 'var(--color-text-secondary)',
    margin: 0,
  }

  if (state === 'allocated') return null

  if (state === 'ignored') {
    return (
      <div style={box}>
        {ignoredReason && !outcome ? (
          <p style={{ margin: 0 }}>
            {t('payment:inbox.ignoredBecause', { reason: ignoredReason })}
          </p>
        ) : null}
        <div>
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() =>
              act(
                `/${INCOMING_PAYMENTS_SLUG}/${String(id)}/reopen`,
                {},
                'open',
                t('payment:inbox.reopened'),
              )
            }
          >
            {t('payment:inbox.reopen')}
          </Button>
        </div>
      </div>
    )
  }

  const setAside = (
    <div style={{ display: 'grid', gap: '0.5rem' }}>
      {refund ? (
        <p style={muted}>{t('payment:inbox.refundAside')}</p>
      ) : (
        <p style={{ fontWeight: 600, margin: 0 }}>
          {t('payment:inbox.setAsideHeading')}
        </p>
      )}
      <TextareaInput
        label={t('payment:inbox.setAsideReason')}
        onChange={(event) => setReason(event.target.value)}
        path="setAsideReason"
        rows={2}
        value={reason}
      />
      <div>
        <Button
          buttonStyle="secondary"
          disabled={busy || !reason.trim()}
          margin={false}
          onClick={() =>
            act(
              `/${INCOMING_PAYMENTS_SLUG}/${String(id)}/set-aside`,
              { reason: reason.trim() },
              'ignored',
              t('payment:inbox.setAsideDone'),
            )
          }
        >
          {t('payment:inbox.setAside')}
        </Button>
      </div>
    </div>
  )

  if (refund) {
    return <div style={box}>{setAside}</div>
  }

  const candidates = suggestions?.candidates ?? []
  const parts = candidates
    .filter((candidate) => getCandidateKey(candidate) in picked)
    .map((candidate) => ({
      amount:
        parseAmount(picked[getCandidateKey(candidate)] ?? '', currency) ?? 0,
      candidate,
    }))
  const allocated = parts.reduce(
    (sum, part) => sum + (Number.isFinite(part.amount) ? part.amount : 0),
    0,
  )
  const forMember = chosen ?? (payerMember === null ? null : readMember)
  const canRemember =
    forMember !== null &&
    !suggestions?.intermediary &&
    (chosen !== null || suggestions?.via !== 'pairing')
  const ready =
    parts.length > 0 &&
    allocated === total &&
    parts.every((part) => Number.isInteger(part.amount) && part.amount > 0)

  const payerLine = !suggestions
    ? null
    : chosen
      ? t('payment:inbox.chosenMember', { member: chosen.label })
      : suggestions.intermediary
        ? t('payment:inbox.payerIntermediary')
        : suggestions.member !== null && readMember
          ? suggestions.via === 'pairing'
            ? t('payment:inbox.payerByPairing', { member: readMember.label })
            : t('payment:inbox.payerByEmail', { member: readMember.label })
          : suggestions.member === null
            ? t('payment:inbox.payerUnknown')
            : null

  const toggle = (candidate: AllocationCandidate, on: boolean) => {
    const key = getCandidateKey(candidate)
    setPicked((current) => {
      const next = { ...current }
      if (!on) {
        delete next[key]
        return next
      }
      const taken = Object.values(next).reduce(
        (sum, value) => sum + (parseAmount(value, currency) ?? 0),
        0,
      )
      const share = Math.max(Math.min(candidate.amount, total - taken), 0)
      next[key] = formatAmountInput(share, currency)
      return next
    })
  }

  return (
    <div style={box}>
      <p style={{ fontWeight: 600, margin: 0 }}>
        {t('payment:inbox.allocateHeading')}
      </p>
      {payerLine ? <p style={{ margin: 0 }}>{payerLine}</p> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Button
          buttonStyle="secondary"
          disabled={busy}
          margin={false}
          onClick={openDrawer}
          size="medium"
        >
          {chosen || payerMember !== null
            ? t('payment:inbox.chooseOtherMember')
            : t('payment:inbox.chooseMember')}
        </Button>
        {chosen ? (
          <Button
            buttonStyle="ghost"
            disabled={busy}
            margin={false}
            onClick={() => {
              choose(null)
              setPicked({})
            }}
            size="medium"
          >
            {t('payment:inbox.backToPayer')}
          </Button>
        ) : null}
      </div>
      <ListDrawer
        onSelect={({ doc }) => {
          choose({
            id: String(doc.id),
            label: formatPartLabel(doc, titleField),
          })
          setPicked({})
          setRemember(false)
          closeDrawer()
        }}
      />

      {suggestions && candidates.length === 0 ? (
        <p style={muted}>{t('payment:inbox.nothingOffered')}</p>
      ) : null}
      {candidates.length > 0 ? (
        <ul
          style={{
            display: 'grid',
            gap: '0.75rem',
            listStyle: 'none',
            margin: 0,
            padding: 0,
          }}
        >
          {candidates.map((candidate) => {
            const key = getCandidateKey(candidate)
            const on = key in picked
            return (
              <li
                key={key}
                style={{
                  alignItems: 'center',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <CheckboxInput
                  checked={on}
                  label={[
                    candidate.label,
                    candidate.kind === 'attach'
                      ? t('payment:inbox.candidateAttach')
                      : null,
                    candidate.kind === 'settle' && candidate.owing
                      ? t('payment:inbox.owing', {
                          amount: money(candidate.owing),
                        })
                      : null,
                    candidate.why === 'reference'
                      ? t('payment:inbox.candidateReference')
                      : candidate.why === 'reported'
                        ? t('payment:inbox.candidateReported')
                        : null,
                    // The member's wish, beside the surplus it is about.
                    candidate.restIsDonation &&
                    candidate.owing !== undefined &&
                    total > candidate.owing
                      ? t('payment:inbox.restIsDonation')
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  name={`use-${key}`}
                  onToggle={(event) => toggle(candidate, event.target.checked)}
                />
                {on ? (
                  <div style={{ width: '10rem' }}>
                    <TextInput
                      label={t('payment:inbox.amount')}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        setPicked((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                      path={`amount-${key}`}
                      value={picked[key]}
                    />
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {parts.length > 0 ? (
        <p style={muted}>
          {t('payment:inbox.partsAddUp', {
            allocated: money(allocated),
            total: money(total),
          })}
        </p>
      ) : null}
      {canRemember && forMember ? (
        <CheckboxInput
          checked={remember}
          label={t('payment:inbox.remember', { member: forMember.label })}
          name="remember"
          onToggle={(event) => setRemember(event.target.checked)}
        />
      ) : null}
      {candidates.length > 0 ? (
        <div>
          <Button
            disabled={busy || !ready}
            margin={false}
            onClick={() =>
              act(
                `/${INCOMING_PAYMENTS_SLUG}/${String(id)}/allocate`,
                {
                  member: forMember?.id ?? null,
                  parts: parts.map(({ amount, candidate }) => ({
                    amount,
                    doc: candidate.doc,
                    entry: candidate.entry,
                    kind: candidate.kind,
                    member: candidate.member,
                    report: candidate.report,
                    target: candidate.target,
                  })),
                  remember: canRemember && remember,
                },
                'allocated',
                t('payment:inbox.allocated'),
              )
            }
          >
            {busy ? t('payment:inbox.allocating') : t('payment:inbox.allocate')}
          </Button>
        </div>
      ) : null}
      {setAside}
    </div>
  )
}
