import type { CollectionBeforeChangeHook } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { looksAfterBooking } from '../access/predicates'
import type { Registration } from '../types'

/**
 * Whether what the request carries for a field matches the stored value:
 * an object is compared key by key over the keys present, since field
 * access strips from the request the sub-fields the member may not set,
 * and their absence is not a change.
 */
const subsetEqual = (next: unknown, previous: unknown): boolean => {
  if (
    next !== null &&
    typeof next === 'object' &&
    !Array.isArray(next) &&
    previous !== null &&
    typeof previous === 'object' &&
    !Array.isArray(previous)
  ) {
    return Object.keys(next).every((key) =>
      subsetEqual(
        (next as Record<string, unknown>)[key],
        (previous as Record<string, unknown>)[key],
      ),
    )
  }
  return JSON.stringify(next ?? null) === JSON.stringify(previous ?? null)
}

/** What a member may change on their own registration through the collection API. */
const MEMBER_FIELDS = new Set(['guestCount', 'status'])

/**
 * A member's own edits through the collection API are limited to
 * cancelling: the party and the sessions change through the change
 * endpoint, which checks capacity and the
 * price, and every other status is the module's or staff's. The derived
 * fields the hooks before this one set are not the member's edits. Staff
 * and the local API are not held here; `lockPlacement` holds everyone to
 * the change endpoint for the sessions and the party.
 */
export const memberEditsOnly: CollectionBeforeChangeHook<Registration> = ({
  context,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (context?.skipRegistrationHooks || context?.checkInWrite) return data
  if (operation !== 'update' || !data) return data
  if (!req.user || looksAfterBooking(req, originalDoc)) return data

  const touched = Object.keys(data).filter((field) => {
    if (
      ['startTime', 'endTime', 'updatedAt', 'createdAt', 'id'].includes(field)
    )
      return false
    return !subsetEqual(
      Reflect.get(data, field),
      originalDoc && Reflect.get(originalDoc, field),
    )
  })
  if (touched.some((field) => !MEMBER_FIELDS.has(field))) {
    throw refuse(
      400,
      'reservation.refusals.cancelOnlyHere',
      `Only a cancellation can be made here; change your party or your sessions from your registrations page.`,
    )
  }
  if (
    'status' in data &&
    data.status !== originalDoc?.status &&
    data.status !== 'cancelled'
  ) {
    throw refuse(
      400,
      'reservation.refusals.cancelOnlyHere',
      'A registration can only be cancelled from here.',
    )
  }
  return data
}
