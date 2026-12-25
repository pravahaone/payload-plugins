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
  toast,
  useTranslation,
} from '@payloadcms/ui'
import { requests } from '@payloadcms/ui/shared'
import { formatAdminURL, parseErrorResponse } from 'payload/shared'

import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'

import { formatSessionTime, type SessionDays } from '../lib/session-days'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type {
  ReservationTranslationKeys,
  ReservationTranslations,
} from '../translations'

type Session = SessionDays & {
  id: string
  label?: null | string
  startTime: string
}
type PartyRow = {
  ageGroup: 'adult' | 'minor'
  gender?: null | string
  id?: null | string
  name: string
  needsBed?: boolean | null
}
type Registration = {
  attendance?: 'any-sessions' | 'one-session' | 'whole-event'
  eventSessions: Session[]
  party: PartyRow[]
  sessionIds: string[]
  status: string
  /** The time zone of the event's location, else the app's default zone. */
  timezone: string
}

const muted = { color: 'var(--color-text-secondary)' }

/**
 * Returns a session's label as staff pick it: its label and its start time in
 * the location's time zone, or its days.
 */
const label = (session: Session, locale: string, timezone: string) =>
  `${session.label ? `${session.label}: ` : ''}${formatSessionTime(
    session,
    locale,
    timezone,
  )}`

/**
 * Returns what the panel's requests need: the API's address and the headers
 * Payload's own panels send.
 */
const usePanelApi = () => {
  const { i18n } = useTranslation()
  const { config } = useConfig()
  return {
    /** The panel's language in the app's country, for writing times. */
    locale: getFormattingLocale(i18n.language, getSiteCountry({ config })),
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
  location?: null | { timezone?: null | string } | string
  sessions?: Session[]
}

/**
 * Reads the registration and its event with Payload's `usePayloadAPI`, the
 * event once the registration has named it. Returns no registration while
 * either is loading, and `failed` when either could not be read.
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
    typeof event.location === 'object' ? event.location?.timezone : null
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
      timezone: placeZone || siteZone,
    },
  }
}

/**
 * The staff actions on a registration's edit view: change its sessions and
 * party through the change endpoint, which checks capacity, quotes the price
 * again and records a reason when the change goes over capacity; and approve a
 * waitlisted or pending registration over capacity, with a reason, through the
 * approve endpoint.
 *
 * The registration's own `sessions` and `party` fields are refused on save
 * (`assertPlacementUnchanged`), so this panel is the only way to change them.
 * It reads the registration and its event from the API rather than the form,
 * since array fields in form state are keyed per row. After an action it asks
 * for a reload instead of patching the surrounding form.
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
  const several =
    state.attendance === 'one-session' && state.sessionIds.length > 1
  const [initialState] = useState(() => ({
    party: { initialValue: state.party, valid: true, value: state.party },
    reason: { initialValue: '', valid: true, value: '' },
    sessionIds: {
      initialValue: state.sessionIds,
      valid: true,
      value: state.sessionIds,
    },
    severalSessions: { initialValue: several, valid: true, value: several },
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
  const { t } = useTranslation<
    ReservationTranslations,
    ReservationTranslationKeys
  >()
  const { headers, locale, url } = usePanelApi()
  const sessionIds = useField<string[]>({ path: 'sessionIds' })
  const severalSessions = useField<boolean>({ path: 'severalSessions' })
  const party = useField<PartyRow[]>({ path: 'party' })
  const reason = useField<string>({ path: 'reason' })

  // A React transition holds the pending state and a toast reports the
  // result, as in Payload's own plugins, so the panel needs no query client.
  const [saving, startSaving] = useTransition()
  const save = (action: Action) => {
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
                  severalSessions: severalSessions.value,
                },
              ] as const)
        const response = await requests[method](url(path), {
          body: JSON.stringify(body),
          headers,
        }).catch(() => {
          throw new Error(t('reservation:panel.couldNotReach'))
        })
        const data = (await response.json().catch(() => ({}))) as {
          status?: string
        }
        if (!response.ok) {
          throw new Error(
            parseErrorResponse({ body: data }).nonFieldErrors[0]?.message ||
              t('reservation:panel.failed', { status: response.status }),
          )
        }
        toast.success(
          t('reservation:panel.saved', {
            status: data.status ?? state.status,
          }),
        )
      } catch (caught) {
        toast.error(
          caught instanceof Error
            ? caught.message
            : t('reservation:panel.couldNotReach'),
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
            label={label(session, locale, state.timezone)}
            name={`session-${session.id}`}
            onToggle={(e) =>
              sessionIds.setValue(
                e.target.checked
                  ? // Attended in one session: the one ticked replaces the rest,
                    // unless staff give more than one.
                    state.attendance === 'one-session' && !severalSessions.value
                    ? [session.id]
                    : [...sessionIds.value, session.id]
                  : sessionIds.value.filter(
                      (current) => current !== session.id,
                    ),
              )
            }
          />
        ))
      )}
      {state.attendance === 'one-session' ? (
        <div style={{ marginTop: '0.5rem' }}>
          <CheckboxInput
            checked={severalSessions.value}
            label={t('reservation:panel.severalSessions')}
            name="several-sessions"
            onToggle={(e) => severalSessions.setValue(e.target.checked)}
          />
        </div>
      ) : null}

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
            {t('general:remove')}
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
          {t('fields:saveChanges')}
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
    </div>
  )
}
