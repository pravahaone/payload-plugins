import type { CollectionBeforeChangeHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { canActOnBooking } from '../access/predicates'
import type { Registration } from '../types'

/**
 * Returns whether the request's value for a field matches the stored value. An
 * object is compared over the keys present, since field access strips the
 * sub-fields the member may not set, and their absence is not a change.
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

/**
 * The fields a member may change on their own registration through the
 * collection API.
 */
const MEMBER_FIELDS = new Set(['guestCount', 'status'])

/**
 * Refuses a member's own edit of a registration through the collection API
 * other than a cancellation: the party and the sessions change through the
 * change endpoint, which checks capacity and the price, and every other status
 * is set by the plugin or staff. Fields set by earlier hooks are not counted.
 * Staff and the Local API pass; `assertPlacementUnchanged` holds everyone to
 * the change endpoint for the sessions and the party.
 */
export const assertMemberOnlyCancels: CollectionBeforeChangeHook<
  Registration
> = ({ context, data, operation, originalDoc, req }) => {
  if (context?.skipRegistrationHooks || context?.checkInWrite) return data
  if (operation !== 'update' || !data) return data
  if (!req.user || canActOnBooking(req, originalDoc)) return data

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
    throw createRefusalError(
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
    throw createRefusalError(
      400,
      'reservation.refusals.cancelOnlyHere',
      'A registration can only be cancelled from here.',
    )
  }
  return data
}
