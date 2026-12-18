import { checkAvailability } from 'payload-reserve'

import {
  isolateObjectProperty,
  type PayloadRequest,
  type RequestContext,
} from 'payload'

import { getId } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { RESERVATIONS_SLUG, STAY_ROOMS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { Reservation, StayRoom, StayType } from '../types'
import { getBlockingStatuses } from './blocking-statuses'

/**
 * The stay's own fields; the placement sets the room, stay type, dates and
 * status.
 */
type StayData = Record<string, unknown>

/**
 * Returns the stay type a request books: the first of `preferred`, in its
 * order, that is active, else the first active one, since `payload-reserve`
 * requires a service on every reservation. An event's stay types come in the
 * order it lists them.
 */
export const resolveStayType = async (
  req: PayloadRequest,
  preferred: readonly (number | string)[] = [],
): Promise<StayType> => {
  const services = await req.payload.find({
    collection: STAY_TYPES_SLUG,
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
    where: { active: { equals: true } },
  })
  const active = services.docs as StayType[]
  const service = (preferred
    .map((id) =>
      active.find((candidate) => String(candidate.id) === String(id)),
    )
    .find(Boolean) ?? active[0]) as StayType | undefined
  if (!service) {
    throw createRefusalError(
      400,
      'reservation.refusals.notSetUp',
      'No stay type is configured yet. A staff member needs to create one in the staff panel before reservations can be requested.',
    )
  }
  return service
}

/**
 * Returns whether a room has units free for a stay over the dates, as
 * `checkAvailability` of `payload-reserve` decides: the stay type's buffer
 * times widen the dates, and every stay that holds the room counts with its own
 * buffers and `items`, one per guest in a room shared by the bed (`per-guest`)
 * and one per stay otherwise. A stay being changed (`except`) is left out of
 * its own count.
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
      blockingStatuses: getBlockingStatuses(req.payload),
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

/**
 * Returns a stay type, for its buffer times; `null` when it no longer exists.
 */
const getStayType = async (
  req: PayloadRequest,
  stayType: unknown,
): Promise<null | StayType> => {
  const id = getId(stayType)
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
 * Refuses a stay changed beyond what its room holds, under the room's lock: a
 * party that has grown, or nights that have moved, measured against the other
 * stays in the room, as `payload-reserve` checks a member's own change. For a
 * write that skips that check (a stay booked with a registration follows the
 * registration). A stay that holds no room is not checked.
 */
export const assertStayFitsRoom = async ({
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
  const roomId = getId(stay.resource)
  if (
    roomId === undefined ||
    !stay.endTime ||
    !getBlockingStatuses(req.payload).includes(stay.status ?? '')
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
      stayType: await getStayType(req, stay.service),
    }))
  ) {
    throw createRefusalError(
      409,
      'reservation.refusals.noRoom',
      'No room is available at this location for the requested dates.',
    )
  }
}

/**
 * Returns the active rooms of a location, in the lock order of
 * `payload-reserve` (ids as strings, by code point), whoever asks, so two
 * placements never deadlock. Refuses as not set up when the location has none.
 */
const getActiveRooms = async (
  req: PayloadRequest,
  locationId: number | string,
): Promise<StayRoom[]> => {
  const rooms = await req.payload.find({
    collection: STAY_ROOMS_SLUG,
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
    where: { active: { equals: true }, location: { equals: locationId } },
  })
  if (rooms.docs.length === 0) {
    throw createRefusalError(
      400,
      'reservation.refusals.notSetUp',
      'This location has no rooms configured yet.',
    )
  }
  return [...(rooms.docs as StayRoom[])].sort((a, b) =>
    String(a.id) < String(b.id) ? -1 : 1,
  )
}

/**
 * Returns the room of `rooms` a stay goes in: one that offers the stay's type
 * first, else any free room, since the coordinator sets the room and the type
 * when confirming. `undefined` when none has room for the party.
 */
const findFreeRoom = async (
  req: PayloadRequest,
  rooms: readonly StayRoom[],
  stay: {
    endTime: string
    guestCount: number
    startTime: string
    stayTypeId: number | string
  },
): Promise<StayRoom | undefined> => {
  const stayType = await getStayType(req, stay.stayTypeId)
  const offers = (candidate: StayRoom) =>
    ((candidate.services ?? []) as unknown[]).some(
      (service) => String(getId(service)) === String(stay.stayTypeId),
    )
  for (const candidate of [
    ...rooms.filter(offers),
    ...rooms.filter((each) => !offers(each)),
  ]) {
    const fits = await roomFits(req, {
      endTime: stay.endTime,
      guestCount: stay.guestCount,
      roomId: candidate.id,
      startTime: stay.startTime,
      stayType,
    })
    if (fits) return candidate
  }
  return undefined
}

/** Returns the refusal of a stay that no room of its location has room for. */
const buildNoRoomRefusal = () =>
  createRefusalError(
    409,
    'reservation.refusals.noRoom',
    'No room is available at this location for the requested dates.',
  )

/**
 * Refuses, as `placeStay` would, a stay no room of the location has room for,
 * or a location with no rooms, without locking the rooms or writing: for a
 * caller that answers "no room" before its own reads.
 */
export const assertRoomFree = async ({
  locationId,
  req,
  ...stay
}: {
  endTime: string
  guestCount: number
  locationId: number | string
  req: PayloadRequest
  startTime: string
  stayTypeId: number | string
}): Promise<void> => {
  const rooms = await getActiveRooms(req, locationId)
  if (!(await findFreeRoom(req, rooms, stay))) throw buildNoRoomRefusal()
}

/**
 * Creates a pending stay in the first active room of the location with room for
 * its party for the dates (`roomFits`); the coordinator may change the room
 * when confirming. Throws 409 when no room is free.
 *
 * Every room at the location is locked for the transaction, in id order, before
 * any is counted (`lockRow`); the booking lock of `payload-reserve` writes the
 * same rows, so a stay requested on its own and one booked with a registration
 * wait for each other instead of both taking the last unit. Runs in the
 * request's transaction when it has one, else in its own; the room is chosen
 * before the one create, since a failed create ends its transaction. `context`
 * is the create's: a stay booked with a registration skips the checks of
 * `payload-reserve`, and the count here, under the lock, decides.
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
  /**
   * The frozen waiver the stay's acceptance refers to: the stay type's, or
   * the event's for a linked stay; `null` where none is asked.
   */
  waiverSnapshotId: null | number | string
}): Promise<Reservation> => {
  return withTransaction(req, async () => {
    const rooms = await getActiveRooms(req, locationId)
    for (const room of rooms) {
      await lockRow(req, { collection: STAY_ROOMS_SLUG, id: room.id })
    }
    // The party the stay brings, the guest counted.
    const guestCount = (Array.isArray(data.party) ? data.party.length : 0) + 1
    const room = await findFreeRoom(req, rooms, {
      endTime,
      guestCount,
      startTime,
      stayTypeId,
    })
    if (!room) throw buildNoRoomRefusal()

    const stay = (await req.payload.create({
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
    })) as Reservation
    return stay
  })
}
