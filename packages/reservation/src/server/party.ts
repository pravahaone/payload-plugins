import type { Payload } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { reservationOptions } from '../options'

/** A guest row as a request form sends it, checked field by field. */
export type PartyInput = {
  ageGroup: 'adult' | 'minor'
  gender?: 'female' | 'male' | 'other' | 'prefer-not-to-say'
  /** The row's id when the form edits an existing party; absent for a new row. */
  id?: string
  name: string
  needsBed?: boolean
}

/**
 * The party a request names, each row with a name and an age group, the
 * gender when given, whether the guest needs a bed, and the row's id when
 * it edits a row that exists (so check-in rows keep pointing at it).
 * Anything else the form sent is dropped.
 */
export const validateParty = (party: unknown): PartyInput[] =>
  (Array.isArray(party) ? party : []).map(
    (member: {
      ageGroup?: string
      gender?: string
      id?: unknown
      name?: string
      needsBed?: unknown
    }) => {
      if (
        !member?.name ||
        (member.ageGroup !== 'adult' && member.ageGroup !== 'minor')
      ) {
        throw refuse(
          400,
          'reservation.refusals.guestDetailsNeeded',
          'Every accompanying guest needs a name and an age group.',
        )
      }
      const gender =
        member.gender === 'female' ||
        member.gender === 'male' ||
        member.gender === 'other' ||
        member.gender === 'prefer-not-to-say'
          ? member.gender
          : undefined
      return {
        ageGroup: member.ageGroup,
        gender,
        ...(typeof member.id === 'string' && member.id
          ? { id: member.id }
          : {}),
        name: member.name,
        needsBed: Boolean(member.needsBed),
      }
    },
  )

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
