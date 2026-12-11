import { checkAvailability } from 'payload-reserve'

import {
  isolateObjectProperty,
  type PayloadRequest,
  type RequestContext,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import { RESERVATIONS_SLUG, STAY_ROOMS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { Reservation, StayRoom, StayType } from '../types'
import { blockingStatusesOf } from './blocking-statuses'
import { keepingContext } from './keeping-context'

/** The stay's own fields; room, stay type, dates and status are the placement's. */
type StayData = Record<string, unknown>

/**
 * The stay type a request books: the one asked for when it is active, else
 * the first active one, since the plugin requires a service on every
 * reservation and a stay has one catalog.
 */
export const resolveStayType = async (
  req: PayloadRequest,
  preferred: readonly (number | string)[] = [],
): Promise<StayType> => {
  const services = await req.payload.find({
    collection: STAY_TYPES_SLUG,
    depth: 0,
    limit: 50,
    pagination: false,
    overrideAccess: true,
    req,
    where: { active: { equals: true } },
  })
  const service = ((services.docs as StayType[]).find((candidate) =>
    preferred.some((id) => String(id) === String(candidate.id)),
  ) ?? services.docs[0]) as StayType | undefined
  if (!service) {
    throw refuse(
      400,
      'reservation.refusals.notSetUp',
      'No stay type is configured yet. A staff member needs to create one in the staff panel before reservations can be requested.',
    )
  }
  return service
}

/**
 * Whether a room has units free for a stay over the dates, as
 * payload-reserve's own check decides (`checkAvailability`): the stay
 * type's buffer times widen the dates, every stay that holds the room
 * counts with its own buffers and `items`, a guest each in a room shared
 * by the bed (`per-guest`) and a stay each otherwise. A stay being changed
 * (`except`) is left out of its own count.
 */
const roomFits = async (
  req: PayloadRequest,
  stay: {
    endTime: string
    except?: number | string
    guestCount: number
    roomId: number | string
    startTime: string
    stayType: null | StayType
  },
): Promise<boolean> =>
  (
    await checkAvailability({
      blockingStatuses: blockingStatusesOf(req.payload),
      bufferAfter: stay.stayType?.bufferTimeAfter ?? 0,
      bufferBefore: stay.stayType?.bufferTimeBefore ?? 0,
      endTime: new Date(stay.endTime),
      excludeReservationId: stay.except,
      guestCount: stay.guestCount,
      payload: req.payload,
      req,
      reservationSlug: RESERVATIONS_SLUG,
      resourceId: stay.roomId,
      resourceSlug: STAY_ROOMS_SLUG,
      servicesSlug: STAY_TYPES_SLUG,
      startTime: new Date(stay.startTime),
    })
  ).available

/** A stay type as the buffer times are read from it; `null` when it is gone. */
const stayTypeOf = async (
  req: PayloadRequest,
  stayType: unknown,
): Promise<null | StayType> => {
  const id = idOf(stayType)
  if (id === undefined) return null
  return (await req.payload.findByID({
    collection: STAY_TYPES_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
  })) as null | StayType
}

/**
 * Refuse a stay changed past what its room holds, under the room's lock: a
 * party that has grown, or nights that have moved, measured against the
 * other stays in the room, as the plugin checks a member's own change. For
 * a write that passes the plugin's check by (a stay booked with a
 * registration follows the registration). A stay that holds no room is
 * not held.
 */
export const holdStayInRoom = async ({
  guestCount,
  req,
  stay,
}: {
  guestCount: number
  req: PayloadRequest
  stay: Pick<
    Reservation,
    'endTime' | 'id' | 'resource' | 'service' | 'startTime' | 'status'
  >
}): Promise<void> => {
  const roomId = idOf(stay.resource)
  if (
    roomId === undefined ||
    !stay.endTime ||
    !blockingStatusesOf(req.payload).includes(stay.status ?? '')
  )
    return
  await lockRow(req, { collection: STAY_ROOMS_SLUG, id: roomId })
  if (
    !(await roomFits(req, {
      endTime: stay.endTime,
      except: stay.id,
      guestCount,
      roomId,
      startTime: stay.startTime,
      stayType: await stayTypeOf(req, stay.service),
    }))
  ) {
    throw refuse(
      409,
      'reservation.refusals.noRoom',
      'No room is available at this location for the requested dates.',
    )
  }
}

/**
 * A pending stay on the first active room of the location with room for
 * its party for the dates (`roomFits`). Every room at the location is taken for the transaction, in id order, before
 * any is counted (`lockRow`): the plugin's booking lock writes the same
 * rows, so a stay requested on its own and a stay booked with a
 * registration wait for each other rather than both taking the last unit.
 * The coordinator reallocates the room when confirming. Runs on the
 * request's transaction when it has one, so a stay booked with a
 * registration commits or rolls back with it, and in one of its own
 * otherwise; the room is chosen before the one create rather than by
 * trying each, since a failed create ends the transaction it runs in.
 * `context` is the create's: a stay booked with a registration passes the
 * plugin's own checks by, since they are for a member booking on their
 * own and the count here, under the lock, decides. Refuses with 409 when
 * no room is free.
 */
export const placeStay = async ({
  context,
  data,
  endTime,
  locationId,
  req,
  startTime,
  stayTypeId,
  waiverSnapshotId,
}: {
  context?: RequestContext
  data: StayData
  endTime: string
  locationId: number | string
  req: PayloadRequest
  startTime: string
  stayTypeId: number | string
  /** The frozen waiver the stay's acceptance refers to: the stay type's, or the event's for a linked stay; none where none is asked. */
  waiverSnapshotId: null | number | string
}): Promise<Reservation> => {
  return withTransaction(req, async () => {
    const rooms = await req.payload.find({
      collection: STAY_ROOMS_SLUG,
      depth: 0,
      limit: 50,
      pagination: false,
      overrideAccess: true,
      req,
      where: { active: { equals: true }, location: { equals: locationId } },
    })
    if (rooms.docs.length === 0) {
      throw refuse(
        400,
        'reservation.refusals.notSetUp',
        'This location has no rooms configured yet.',
      )
    }
    // In the plugin's order (ids as strings, by code point), whoever asks,
    // so two placements never wait on each other.
    const found = rooms.docs as StayRoom[]
    const byId = [...found].sort((a, b) =>
      String(a.id) < String(b.id) ? -1 : 1,
    )
    for (const room of byId) {
      await lockRow(req, { collection: STAY_ROOMS_SLUG, id: room.id })
    }

    // The party the stay brings, the guest counted.
    const guestCount = (Array.isArray(data.party) ? data.party.length : 0) + 1
    const stayType = await stayTypeOf(req, stayTypeId)
    // A room that offers the stay's type first, else any room free: the
    // coordinator settles the room, and the type, when confirming.
    const offers = (candidate: StayRoom) =>
      ((candidate.services ?? []) as unknown[]).some(
        (service) => String(idOf(service)) === String(stayTypeId),
      )
    let room: StayRoom | undefined
    for (const candidate of [
      ...found.filter(offers),
      ...found.filter((each) => !offers(each)),
    ]) {
      const fits = await roomFits(req, {
        endTime,
        guestCount,
        roomId: candidate.id,
        startTime,
        stayType,
      })
      if (fits) {
        room = candidate
        break
      }
    }
    if (!room) {
      throw refuse(
        409,
        'reservation.refusals.noRoom',
        'No room is available at this location for the requested dates.',
      )
    }

    const stay = (await keepingContext(req, () =>
      req.payload.create({
        collection: RESERVATIONS_SLUG,
        ...(context ? { context } : {}),
        data: {
          ...data,
          endTime,
          resource: room.id,
          service: stayTypeId,
          startTime,
          status: 'pending',
          waiverSnapshot: waiverSnapshotId,
        } as never,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      }),
    )) as Reservation
    return stay
  })
}
