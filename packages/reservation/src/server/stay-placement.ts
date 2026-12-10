import {
  isolateObjectProperty,
  type PayloadRequest,
  type RequestContext,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'
import { refuse, withTransaction } from '@pravahaone/shared/payload'

import { RESERVATIONS_SLUG, STAY_ROOMS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { Reservation, StayRoom, StayType } from '../types'
import { blockingStatusesOf } from './blocking-statuses'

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

/** What the plugin counts against a room's `quantity`: guests where it is shared by the bed, else one per stay. */
type Room = {
  capacityMode?: null | string
  id: number | string
  quantity?: null | number
}

const unitsIn = (room: Room, guestCount: null | number | undefined): number =>
  room.capacityMode === 'per-guest' ? (guestCount ?? 1) : 1

/**
 * The most units any one moment of the dates holds, by room id, counted as
 * the plugin's own check counts them: a guest each in a room shared by the
 * bed (`per-guest`), a stay each otherwise, and a stay leaving the moment
 * another arrives frees its units first. Every stay found overlaps the
 * dates, so the busiest moment of all of them falls within the dates. A
 * stay being changed (`except`) is left out of its own count.
 */
const occupancy = async (
  req: PayloadRequest,
  rooms: readonly Room[],
  startTime: string,
  endTime: string,
  except?: number | string,
): Promise<Map<string, number>> => {
  const held = new Map<string, number>()
  const byId = new Map(rooms.map((room) => [String(room.id), room]))
  const overlapping = await req.payload.find({
    collection: RESERVATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { resource: { in: [...byId.keys()] } },
        { status: { in: blockingStatusesOf(req.payload) } },
        { startTime: { less_than: endTime } },
        { endTime: { greater_than: startTime } },
        ...(except === undefined ? [] : [{ id: { not_equals: except } }]),
      ],
    },
  })
  const steps = new Map<string, [number, number][]>()
  for (const stay of overlapping.docs as Reservation[]) {
    const roomId = String(idOf(stay.resource))
    const units = unitsIn(byId.get(roomId)!, stay.guestCount)
    steps.set(roomId, [
      ...(steps.get(roomId) ?? []),
      [Date.parse(stay.startTime), units],
      [Date.parse(String(stay.endTime)), -units],
    ])
  }
  for (const [roomId, roomSteps] of steps) {
    // A departure sorts before an arrival at the same moment.
    roomSteps.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let now = 0
    for (const [, step] of roomSteps) {
      now += step
      held.set(roomId, Math.max(held.get(roomId) ?? 0, now))
    }
  }
  return held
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
    'endTime' | 'id' | 'resource' | 'startTime' | 'status'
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
  const room = (await req.payload.findByID({
    collection: STAY_ROOMS_SLUG,
    depth: 0,
    id: roomId,
    overrideAccess: true,
    req,
  })) as Room
  const held = await occupancy(
    req,
    [room],
    stay.startTime,
    stay.endTime,
    stay.id,
  )
  if (
    (held.get(String(roomId)) ?? 0) + unitsIn(room, guestCount) >
    (room.quantity ?? 1)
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
 * its party for the dates, counted against the stays that hold rooms
 * (`occupancy`). Every
 * room at the location is taken for the transaction, in id order, before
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

    const held = await occupancy(req, found as Room[], startTime, endTime)
    // The party the stay brings, the guest counted.
    const guestCount = (Array.isArray(data.party) ? data.party.length : 0) + 1
    // A room that offers the stay's type first, else any room free: the
    // coordinator settles the room, and the type, when confirming.
    const free = (candidate: StayRoom) =>
      (held.get(String(candidate.id)) ?? 0) +
        unitsIn(candidate as Room, guestCount) <=
      (candidate.quantity ?? 1)
    const offers = (candidate: StayRoom) =>
      ((candidate.services ?? []) as unknown[]).some(
        (service) => String(idOf(service)) === String(stayTypeId),
      )
    const room =
      found.find((candidate) => offers(candidate) && free(candidate)) ??
      found.find(free)
    if (!room) {
      throw refuse(
        409,
        'reservation.refusals.noRoom',
        'No room is available at this location for the requested dates.',
      )
    }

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
