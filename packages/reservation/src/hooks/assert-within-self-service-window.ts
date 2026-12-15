import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'
import { createRefusalError } from '@pravahaone/shared/payload'

import { canActOnBooking } from '../access/predicates'
import { shouldSkipHooks } from '../server/skip-hooks'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration } from '../types'
import type { DeadlineResolver } from './resolve-deadline'

/**
 * The `context` flag on a write a visitor makes through their booking's link (a
 * stay's, or a registration's ticket): no account signs it, and the
 * self-service window holds them as it holds a signed-in customer.
 */
export const BY_BOOKING_LINK = 'byBookingLink'

/**
 * Refuses a guest's cancellation or schedule change of their own booking past
 * the self-service deadline. It replaces `validateCancellation` of
 * `payload-reserve`, which reads one number fixed in the config; the plugin
 * sets `cancellationNoticePeriod: 0` to turn that check off and resolves the
 * deadline per booking here.
 *
 * A customer, or a visitor acting through their booking's link
 * (`BY_BOOKING_LINK`), is held inside the window; any other request with no
 * user (the Local API, a job) is held only before the start; staff pass. A
 * waitlisted or pending registration holds no seat and may always be withdrawn.
 * The skip flag (`shouldSkipHooks`) and a cancelled event
 * (`context.eventCancelled`) bypass the check.
 */
export const assertWithinSelfServiceWindow = ({
  resolveDeadlineHours,
}: {
  resolveDeadlineHours: DeadlineResolver
}): CollectionBeforeChangeHook<Reservation | Registration> => {
  return async ({ collection, context, data, operation, originalDoc, req }) => {
    if (
      shouldSkipHooks(context, collection.slug) ||
      context?.checkInWrite ||
      context?.eventCancelled
    ) {
      return data
    }
    if (operation !== 'update') return data
    if (!data) return data

    if (canActOnBooking(req, originalDoc)) return data

    // The cancelled status of `payload-reserve`, whose default statuses the
    // plugin keeps.
    const cancelStatus = 'cancelled'
    const cancelling =
      data.status === cancelStatus && originalDoc?.status !== cancelStatus

    const customerActor =
      req.user != null || Boolean(context?.[BY_BOOKING_LINK])

    const storedStart = originalDoc?.startTime as string | undefined
    if (!storedStart) return data

    const hours =
      (new Date(storedStart).getTime() - Date.now()) / (1000 * 60 * 60)
    const period = await resolveDeadlineHours({ data, originalDoc, req })
    const insideWindow = hours < period && (customerActor || hours > 0)

    // A registration's refusals name the event, a stay's the arrival.
    const registration = collection.slug === REGISTRATIONS_SLUG
    // A registration waiting for a place, or for staff's word, holds no
    // seat, so its guest may always withdraw it.
    const holdsNoPlace =
      registration &&
      (originalDoc?.status === 'waitlisted' ||
        originalDoc?.status === 'pending')

    if (cancelling && insideWindow && !holdsNoPlace) {
      const left = Math.max(0, Math.round(hours))

      throw registration
        ? createRefusalError(
            400,
            'reservation.refusals.tooLateToCancelRegistration',
            `This registration cannot be cancelled without at least ${period} hours notice before the event starts (${left} hours remain). Contact us if this needs to change.`,
            { hours: period, left },
          )
        : createRefusalError(
            400,
            'reservation.refusals.tooLateToCancel',
            `This booking cannot be cancelled without at least ${period} hours notice before check-in (${left} hours remain). Contact a coordinator if this needs to change.`,
            { hours: period, left },
          )
    }

    if (
      !cancelling &&
      customerActor &&
      hours < period &&
      schedulingFieldsChanged(data, originalDoc)
    ) {
      throw registration
        ? createRefusalError(
            400,
            'reservation.refusals.tooLateToChangeRegistration',
            `Changes to this registration require at least ${period} hours notice before the event starts.`,
            { hours: period },
          )
        : createRefusalError(
            400,
            'reservation.refusals.tooLateToReschedule',
            `Changes to this booking's schedule require at least ${period} hours notice before check-in.`,
            { hours: period },
          )
    }

    return data
  }
}

/** The fields whose change is a reschedule in `payload-reserve`. */
const SCHEDULING_FIELDS = [
  'endTime',
  'guestCount',
  'items',
  'resource',
  'service',
  'startTime',
] as const

const normalizeDate = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const time = new Date(value as string | number | Date).getTime()
  return Number.isNaN(time) ? null : time
}

const normalizeRelationship = (value: unknown): string | null => {
  const id = getId(value)
  return id === undefined || id === '' ? null : String(id)
}

type ReservationItem = {
  endTime?: unknown
  guestCount?: unknown
  resource?: unknown
  service?: unknown
  startTime?: unknown
}

const itemsEqual = (a: unknown, b: unknown): boolean => {
  const listA = Array.isArray(a) ? (a as ReservationItem[]) : []
  const listB = Array.isArray(b) ? (b as ReservationItem[]) : []
  if (listA.length !== listB.length) return false

  return listA.every((itemA, i) => {
    const itemB = listB[i]
    return (
      normalizeRelationship(itemA.resource) ===
        normalizeRelationship(itemB?.resource) &&
      normalizeRelationship(itemA.service) ===
        normalizeRelationship(itemB?.service) &&
      normalizeDate(itemA.startTime) === normalizeDate(itemB?.startTime) &&
      normalizeDate(itemA.endTime) === normalizeDate(itemB?.endTime) &&
      (itemA.guestCount ?? null) === (itemB?.guestCount ?? null)
    )
  })
}

const schedulingFieldsChanged = (
  data: object,
  originalDoc: object | null | undefined,
): boolean => {
  if (!originalDoc) return true

  for (const field of SCHEDULING_FIELDS) {
    if (!(field in data)) continue

    const next: unknown = Reflect.get(data, field)
    const prev: unknown = Reflect.get(originalDoc, field)
    let changed: boolean

    switch (field) {
      case 'endTime':
      case 'startTime':
        changed = normalizeDate(next) !== normalizeDate(prev)
        break
      case 'guestCount':
        changed = (next ?? null) !== (prev ?? null)
        break
      case 'items':
        changed = !itemsEqual(next, prev)
        break
      default:
        changed = normalizeRelationship(next) !== normalizeRelationship(prev)
    }

    if (changed) return true
  }

  return false
}
