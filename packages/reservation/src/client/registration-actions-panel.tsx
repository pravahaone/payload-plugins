'use client'

import { useState, useTransition } from 'react'

import {
  Button,
  CheckboxInput,
  Form,
  SelectInput,
  TextInput,
  useConfig,
  useDocumentInfo,
  useField,
  usePayloadAPI,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL } from 'payload/shared'

import { formatDateTime } from '@pravahaone/shared'

import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type {
  ReservationTranslationKeys,
  ReservationTranslations,
} from '../translations'

type Session = { id: string; label?: null | string; startTime: string }
type PartyRow = {
  ageGroup: 'adult' | 'minor'
  gender?: null | string
  id?: null | string
  name: string
  needsBed?: boolean | null
}
type Registration = {
  attendance?: 'any-sessions' | 'whole-event'
  eventSessions: Session[]
  party: PartyRow[]
  sessionIds: string[]
  status: string
  /** The event's place's zone, else the site's: the clock its sessions are on. */
  timeZone: string
}

const muted = { color: 'var(--color-text-secondary)' }

/** A session as staff pick it: its label, and its start on its place's clock. */
const label = (session: Session, locale: string, timeZone: string) =>
  `${session.label ? `${session.label}: ` : ''}${formatDateTime(
    session.startTime,
    locale,
    timeZone,
  )}`

/** The panel's requests: the API's address, and the headers Payload's own panels send. */
const usePanelApi = () => {
  const { i18n } = useTranslation()
  const { config } = useConfig()
  return {
    siteZone: config.admin.timezones?.defaultTimezone ?? 'UTC',
    headers: {
      'Accept-Language': i18n.language,
      'Content-Type': 'application/json',
    },
    url: (path: `/${string}`) =>
      formatAdminURL({ apiRoute: config.routes.api, path }),
  }
}

type PanelApi = ReturnType<typeof usePanelApi>

type ReadRegistration = {
  event: string
  id: number | string
  party?: null | PartyRow[]
  sessions?: null | { session: string }[]
  status: string
}
type ReadEvent = {
  attendance?: Registration['attendance']
  id: number | string
  location?: null | { timeZone?: null | string } | string
  sessions?: Session[]
}

/**
 * The registration and its event, as the panel edits them, read with
 * Payload's own hook: the event once the registration has named it.
 * Nothing while either is read; `failed` when either could not be.
 */
const useRegistration = (
  { siteZone, url }: PanelApi,
  id: number | string | undefined,
): { failed: boolean; registration: null | Registration } => {
  const [registrationRead] = usePayloadAPI(
    id === undefined ? '' : url(`/${REGISTRATIONS_SLUG}/${String(id)}`),
    { initialParams: { depth: 0 } },
  )
  // A render can come before the hook has begun the read it was given, so
  // each document is used once it is the one asked for.
  const readRegistration = registrationRead.data as Partial<ReadRegistration>
  const registration =
    !registrationRead.isLoading &&
    !registrationRead.isError &&
    id !== undefined &&
    String(readRegistration.id) === String(id)
      ? (readRegistration as ReadRegistration)
      : null
  const [eventRead] = usePayloadAPI(
    registration ? url(`/${EVENTS_SLUG}/${registration.event}`) : '',
    {
      initialParams: {
        depth: 1,
        select: { attendance: true, location: true, sessions: true },
      },
    },
  )
  if (registrationRead.isError || eventRead.isError) {
    return { failed: true, registration: null }
  }
  const event = eventRead.data as Partial<ReadEvent>
  if (
    !registration ||
    eventRead.isLoading ||
    String(event.id) !== String(registration.event)
  ) {
    return { failed: false, registration: null }
  }
  const placeZone =
    typeof event.location === 'object' ? event.location?.timeZone : null
  return {
    failed: false,
    registration: {
      attendance: event.attendance,
      eventSessions: event.sessions ?? [],
      party: registration.party ?? [],
      sessionIds: (registration.sessions ?? []).map(
        (session) => session.session,
      ),
      status: registration.status,
      timeZone: placeZone || siteZone,
    },
  }
}

/**
 * Staff actions on a registration's edit view: the sessions and the party as they should be, saved through the
 * change endpoint (capacity checked, the price re-quoted, a reason
 * required and recorded when the change goes over), and, for a
 * waitlisted or pending registration, approval over capacity with a
 * reason through the approve endpoint. The record's own `sessions` and
 * `party` fields are refused on save (`lockPlacement`), so this panel is
 * the one door. Reads the registration and its event from the API
 * rather than the form, since array fields in form state are keyed per
 * row; neither action patches the surrounding form: both report and ask
 * for a reload, the shape every other admin action button uses.
 */
export function RegistrationActionsPanel() {
  const { t } = useTranslation<
    ReservationTranslations,
    ReservationTranslationKeys
  >()
  const { id } = useDocumentInfo()
  const api = usePanelApi()
  const { failed, registration } = useRegistration(api, id)

  if (!id) return null
  if (failed) {
    return <div style={muted}>{t('reservation:panel.couldNotLoad')}</div>
  }
  if (!registration || registration.status === 'cancelled') return null
  // The editor starts from the registration as read, and again for another.
  return <RegistrationActions id={id} key={id} state={registration} />
}

/** What a button does with the values: change, or approve. */
type Action = 'approve' | 'change'

/**
 * The panel's form, rendered as a `div`: the panel sits inside the document's
 * own form, and forms do not nest. Its state starts once from the registration
 * as read, so a refetch keeps the staff member's edits.
 */
const RegistrationActions = ({
  id,
  state,
}: {
  id: number | string
  state: Registration
}) => {
  const [initialState] = useState(() => ({
    party: { initialValue: state.party, valid: true, value: state.party },
    reason: { initialValue: '', valid: true, value: '' },
    sessionIds: {
      initialValue: state.sessionIds,
      valid: true,
      value: state.sessionIds,
    },
  }))
  return (
    <Form el="div" initialState={initialState}>
      <RegistrationEditor id={id} state={state} />
    </Form>
  )
}

const RegistrationEditor = ({
  id,
  state,
}: {
  id: number | string
  state: Registration
}) => {
  const { i18n, t } = useTranslation<
    ReservationTranslations,
    ReservationTranslationKeys
  >()
  const { headers, url } = usePanelApi()
  const sessionIds = useField<string[]>({ path: 'sessionIds' })
  const party = useField<PartyRow[]>({ path: 'party' })
  const reason = useField<string>({ path: 'reason' })

  // The request's pending state is React's transition, as Payload's own
  // plugins keep theirs: the panel asks its site for no query client.
  const [saving, startSaving] = useTransition()
  const [saved, setSaved] = useState<null | string>(null)
  const [error, setError] = useState<Error | null>(null)
  const save = (action: Action) => {
    setSaved(null)
    setError(null)
    startSaving(async () => {
      try {
        const [path, method, body] =
          action === 'approve'
            ? ([
                `/${REGISTRATIONS_SLUG}/${String(id)}/approve`,
                'post',
                { reason: reason.value },
              ] as const)
            : ([
                `/${REGISTRATIONS_SLUG}/${String(id)}/change`,
                'put',
                {
                  party: party.value.map((row) => ({
                    ageGroup: row.ageGroup,
                    gender: row.gender || undefined,
                    id: row.id ?? undefined,
                    name: row.name,
                    needsBed: Boolean(row.needsBed),
                  })),
                  reason: reason.value,
                  sessionIds: sessionIds.value,
                },
              ] as const)
        const response = await requests[method](url(path), {
          body: JSON.stringify(body),
          headers,
        }).catch(() => {
          throw new Error(t('reservation:panel.couldNotReach'))
        })
        const data = (await response.json().catch(() => ({}))) as {
          errors?: { message?: string }[]
          status?: string
        }
        if (!response.ok) {
          throw new Error(
            data.errors?.[0]?.message ??
              t('reservation:panel.failed', { status: response.status }),
          )
        }
        setSaved(
          t('reservation:panel.saved', {
            status: data.status ?? state.status,
          }),
        )
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught
            : new Error(t('reservation:panel.couldNotReach')),
        )
      }
    })
  }

  const editRow = (index: number, changes: Partial<PartyRow>) =>
    party.setValue(
      party.value.map((row, i) => (i === index ? { ...row, ...changes } : row)),
    )

  return (
    <div
      style={{ marginBottom: '1rem', marginTop: '0.5rem', maxWidth: '36rem' }}
    >
      <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
        {t('reservation:panel.changeHeading')}
      </div>
      <div style={{ ...muted, marginBottom: '0.75rem' }}>
        {t('reservation:panel.changeDescription')}
      </div>

      <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
        {t('reservation:panel.sessions')}
      </div>
      {state.attendance === 'whole-event' ? (
        <div style={{ ...muted, marginBottom: '0.75rem' }}>
          {t('reservation:panel.attendedWhole')}
        </div>
      ) : (
        state.eventSessions.map((session) => (
          <CheckboxInput
            checked={sessionIds.value.includes(session.id)}
            key={session.id}
            label={label(session, i18n.language, state.timeZone)}
            name={`session-${session.id}`}
            onToggle={(e) =>
              sessionIds.setValue(
                e.target.checked
                  ? [...sessionIds.value, session.id]
                  : sessionIds.value.filter(
                      (current) => current !== session.id,
                    ),
              )
            }
          />
        ))
      )}

      <div style={{ fontWeight: 600, margin: '0.75rem 0 0.25rem' }}>
        {t('reservation:panel.party', { count: party.value.length + 1 })}
      </div>
      {party.value.map((row, index) => (
        <div
          key={row.id ?? `new-${index}`}
          style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}
        >
          <div style={{ flex: 2 }}>
            <TextInput
              id={`guest-name-${index}`}
              label={t('reservation:party.nameLabel')}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                editRow(index, { name: e.target.value })
              }
              path={`guest-${index}-name`}
              value={row.name}
            />
          </div>
          <div style={{ flex: 1 }}>
            <SelectInput
              id={`guest-age-${index}`}
              label={t('reservation:party.ageGroupLabel')}
              name={`guest-${index}-age`}
              onChange={(option) => {
                const chosen = Array.isArray(option) ? option[0] : option
                editRow(index, {
                  ageGroup: chosen?.value === 'minor' ? 'minor' : 'adult',
                })
              }}
              options={[
                { label: t('reservation:panel.adult'), value: 'adult' },
                { label: t('reservation:panel.minor'), value: 'minor' },
              ]}
              path={`guest-${index}-age`}
              value={row.ageGroup}
            />
          </div>
          <CheckboxInput
            checked={Boolean(row.needsBed)}
            label={t('reservation:panel.bed')}
            name={`guest-${index}-bed`}
            onToggle={(e) => editRow(index, { needsBed: e.target.checked })}
          />
          <Button
            buttonStyle="ghost"
            margin={false}
            onClick={() =>
              party.setValue(party.value.filter((_, i) => i !== index))
            }
            size="medium"
          >
            {t('reservation:panel.remove')}
          </Button>
        </div>
      ))}
      <div style={{ marginBottom: '0.75rem' }}>
        <Button
          buttonStyle="secondary"
          margin={false}
          onClick={() =>
            party.setValue([...party.value, { ageGroup: 'adult', name: '' }])
          }
          size="medium"
        >
          {t('reservation:panel.addGuest')}
        </Button>
      </div>

      <div style={{ marginBottom: '0.5rem' }}>
        <TextInput
          label={t('reservation:panel.reason')}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            reason.setValue(e.target.value)
          }
          path="changeReason"
          placeholder={t('reservation:panel.reasonPlaceholder')}
          value={reason.value}
        />
      </div>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <Button
          disabled={saving}
          margin={false}
          onClick={() => save('change')}
          size="medium"
        >
          {t('reservation:panel.saveChanges')}
        </Button>
        {state.status === 'waitlisted' || state.status === 'pending' ? (
          <Button
            buttonStyle="secondary"
            disabled={saving || !reason.value.trim()}
            margin={false}
            onClick={() => save('approve')}
            size="medium"
          >
            {t('reservation:panel.approveOverCapacity')}
          </Button>
        ) : null}
      </div>
      <div aria-live="polite" role="status">
        {error || saved ? (
          <div
            style={{
              ...muted,
              marginTop: '0.5rem',
              ...(error ? { color: 'var(--color-text-danger)' } : {}),
            }}
          >
            {error ? error.message : saved}
          </div>
        ) : null}
      </div>
    </div>
  )
}
