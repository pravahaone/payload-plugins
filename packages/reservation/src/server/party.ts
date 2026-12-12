import type { Payload, PayloadRequest } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { reservationOptions } from '../options'
import type { Event, Registration } from '../types'
import { eventAskedWaiver } from './waiver'

/** A gender code as the site's generated types know them: one of its `genders`. */
export type Gender = NonNullable<
  NonNullable<Registration['party']>[number]['gender']
>

/** A guest row as a request form sends it, checked field by field. */
export type PartyInput = {
  /** The guest's account, where the member picked a person related to them; `null` clears it (`checkPartyLinks`). */
  account?: NonNullable<Registration['party']>[number]['account']
  ageGroup: 'adult' | 'minor'
  /** One of the site's genders (`genders`). */
  gender?: Gender
  /** The row's id when the form edits an existing party; absent for a new row. */
  id?: string
  /** Absent where the booking asks numbers only. */
  name?: string
  needsBed?: boolean
}

/** The most guest rows any request may send, whoever sends it and whatever the limits say. */
export const MOST_PARTY_ROWS = 100

/** One of the site's genders, else nothing: a code the site does not offer is dropped. */
export const genderOf = (
  payload: Payload,
  value: unknown,
): Gender | undefined =>
  typeof value === 'string' &&
  reservationOptions(payload).genders.some((option) => option.value === value)
    ? (value as Gender)
    : undefined

/**
 * The party a request names, each row with an age group, the name where
 * given (`names` requires one), the gender when it is one of the site's,
 * whether the guest needs a bed, the account the row links to where one is
 * named and the caller is signed in (`links`), and the row's id when it edits a row that exists (so check-in rows
 * keep pointing at it, and a link it holds is kept where none is named).
 * Anything else the form sent is dropped. More than `MOST_PARTY_ROWS`
 * rows are refused before any is read.
 */
export const validateParty = (
  payload: Payload,
  party: unknown,
  { links = false, names = false }: { links?: boolean; names?: boolean } = {},
): PartyInput[] => {
  const rows = Array.isArray(party) ? party : []
  if (rows.length > MOST_PARTY_ROWS) {
    throw refuse(
      400,
      'reservation.refusals.partyTooLarge',
      `A registration may bring at most ${MOST_PARTY_ROWS + 1} people, the registrant included.`,
      { largest: MOST_PARTY_ROWS + 1 },
    )
  }
  return rows.map(
    (member: {
      account?: unknown
      ageGroup?: string
      gender?: string
      id?: unknown
      name?: string
      needsBed?: unknown
    }) => {
      const name = typeof member?.name === 'string' ? member.name.trim() : ''
      if (
        (names && !name) ||
        (member?.ageGroup !== 'adult' && member?.ageGroup !== 'minor')
      ) {
        throw names
          ? refuse(
              400,
              'reservation.refusals.guestDetailsNeeded',
              'Every accompanying guest needs a name and an age group.',
            )
          : refuse(
              400,
              'reservation.refusals.ageGroupNeeded',
              'Every accompanying guest needs an age group.',
            )
      }
      return {
        ...(links &&
        (member.account === null ||
          typeof member.account === 'number' ||
          (typeof member.account === 'string' && member.account))
          ? { account: member.account as PartyInput['account'] }
          : {}),
        ageGroup: member.ageGroup,
        gender: genderOf(payload, member.gender),
        ...(typeof member.id === 'string' && member.id
          ? { id: member.id }
          : {}),
        ...(name ? { name } : {}),
        needsBed: Boolean(member.needsBed),
      }
    },
  )
}

/**
 * Returns whether a registration names each person in its party: where the
 * event asks (`party.askNames`), and always where it has a waiver or lodging.
 */
const eventAsksNames = async (
  req: PayloadRequest,
  event: Pick<
    Event,
    'id' | 'location' | 'lodging' | 'party' | 'waiver' | 'waiverRule'
  >,
): Promise<boolean> =>
  Boolean(event.party?.askNames) ||
  (event.lodging?.offer ?? 'none') !== 'none' ||
  Boolean(await eventAskedWaiver(req, event))

/**
 * Refuses a party with a member who has no name, where the event asks for
 * names.
 */
export const requireNames = async (
  req: PayloadRequest,
  event: Parameters<typeof eventAsksNames>[1],
  party: readonly { name?: null | string }[],
): Promise<void> => {
  if (
    party.some((row) => !row.name?.trim()) &&
    (await eventAsksNames(req, event))
  ) {
    throw refuse(
      400,
      'reservation.refusals.guestDetailsNeeded',
      'Every accompanying guest needs a name and an age group.',
    )
  }
}

/**
 * Returns the most people one registration at an event may bring: its own
 * limit, else the app's; `null` for no limit.
 */
export const largestPartyAt = (
  payload: Payload,
  event: { largestParty?: null | number },
): null | number =>
  typeof event.largestParty === 'number'
    ? event.largestParty
    : reservationOptions(payload).largestParty

/**
 * Holds a party to its event's limit, the registrant included: a member over it
 * is refused, naming the limit; staff go over it with a reason, which is
 * returned to be recorded on the registration as an override's is. Within the
 * limit, it asks for and returns nothing.
 */
export const reasonPastLargestParty = ({
  event,
  guestCount,
  payload,
  reason,
  staff,
}: {
  event: { largestParty?: null | number }
  guestCount: number
  payload: Payload
  reason?: null | string
  /**
   * Whether staff place or change it: the check-in desk, or whoever manages
   * bookings.
   */
  staff: boolean
}): null | string => {
  const largest = largestPartyAt(payload, event)
  if (largest === null || guestCount <= largest) return null
  if (!staff) {
    throw refuse(
      400,
      'reservation.refusals.partyTooLarge',
      `A registration may bring at most ${largest} people, the registrant included.`,
      { largest },
    )
  }
  const why = reason?.trim()
  if (!why) {
    throw refuse(
      400,
      'reservation.refusals.checkIn.partyReasonNeeded',
      'This party is larger than the event allows; a reason is required and is recorded on the registration.',
    )
  }
  return why
}
