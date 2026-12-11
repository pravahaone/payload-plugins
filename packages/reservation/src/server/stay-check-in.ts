import { APIError, isolateObjectProperty, type PayloadRequest } from 'payload'

import { giftRecorderOf } from '@pravahaone/payload-payment'
import {
  formatAmount,
  paymentReferenceRequired,
  type CounterPaymentMethod,
} from '@pravahaone/payload-payment/lib'
import { formattingLocale, idOf, siteCountryOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'
import { dayInZone } from '@pravahaone/shared/zones'

import {
  manageBookings,
  locationsWhere,
  coordinateStaysAnywhere,
} from '../access/predicates'
import {
  houseSectionOf,
  type HouseDay,
  type HouseStamp,
  type HouseStay,
  type HouseStayRow,
} from '../lib/stay-check-in'
import { currencyOf, reservationOptions } from '../options'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  RESERVATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_ROOMS_SLUG,
} from '../slugs'
import type { Reservation, User } from '../types'
import { blockingStatusesOf } from './blocking-statuses'
import { accountNameOf } from './check-in'
import { withPaymentEntry } from './ledger'
import { valueOfStay } from './stay-value'
import { placeZone } from './time-zone'

/** A house: a location with rooms, and the clock it keeps. */
export type House = HouseDay['house']

const DAY_MS = 24 * 60 * 60 * 1000

/** A day as the desk is asked for it: `YYYY-MM-DD`, or nothing. */
const DAY = /^\d{4}-\d{2}-\d{2}$/

const userName = (user: unknown): string =>
  typeof user === 'object' && user
    ? (user as User).name || (user as User).email || ''
    : ''

const stampOf = (
  at: null | string | undefined,
  by: unknown,
): HouseStamp | null => (at ? { at, by: userName(by) } : null)

/** The stay's guest as the desk names them: the member, or the hosted guest. */
const guestName = (stay: Reservation): string => {
  const member = typeof stay.customer === 'object' ? stay.customer : null
  if (member) return member.name || member.email || ''
  return [stay.guest?.honorific, stay.guest?.name].filter(Boolean).join(' ')
}

/**
 * Whoever works a house's desk: whoever looks after bookings, at every
 * house, and a stay coordinator, at the houses that name them. Anyone else
 * is refused before anything is read.
 */
const requireHouseStaff = (req: PayloadRequest): User => {
  if (!req.user || !(manageBookings(req) || coordinateStaysAnywhere(req))) {
    throw refuse(
      403,
      'reservation.refusals.house.staffOnly',
      'Only a location’s coordinators may check guests in there.',
    )
  }
  return req.user as User
}

/**
 * The houses the request's user works the desk of: the locations with a
 * room, all of them for whoever looks after bookings, and for a
 * coordinator those that name them. In name order.
 */
export const housesOf = async (req: PayloadRequest): Promise<House[]> => {
  requireHouseStaff(req)
  const rooms = await req.payload.find({
    collection: STAY_ROOMS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { location: true },
  })
  const withRooms = [
    ...new Set(
      rooms.docs
        .map((room) => idOf((room as { location?: unknown }).location))
        .filter((id): id is number | string => id !== undefined)
        .map(String),
    ),
  ]
  const where = manageBookings(req)
    ? true
    : locationsWhere(req, 'coordinateStaysAt')
  const named =
    where === true ? withRooms : withRooms.filter((id) => where.includes(id))
  if (named.length === 0) return []
  const { docs } = await req.payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    limit: named.length,
    overrideAccess: true,
    pagination: false,
    req,
    select: { name: true, timeZone: true },
    where: { id: { in: named } },
  })
  return docs
    .map((location) => {
      const { name } = location as { name?: unknown }
      return {
        id: String(location.id),
        name: typeof name === 'string' ? name : '',
        timeZone: placeZone(req.payload, location),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Returns the house when the request's user works its check-in desk; throws 404
 * otherwise, which reveals nothing.
 */
const requireHouse = async (
  req: PayloadRequest,
  houseId: unknown,
): Promise<House> => {
  const house = (await housesOf(req)).find(
    (each) =>
      (typeof houseId === 'string' || typeof houseId === 'number') &&
      each.id === String(houseId),
  )
  if (!house) {
    throw refuse(
      404,
      'reservation.refusals.house.notYourHouse',
      'That stay is not at a location where you may check guests in.',
    )
  }
  return house
}

const stayNotFound = () =>
  refuse(
    404,
    'reservation.refusals.house.notYourHouse',
    'That stay is not at a location where you may check guests in.',
  )

const readStay = async (
  req: PayloadRequest,
  id: number | string,
): Promise<Reservation> => {
  const stay = (await req.payload
    .findByID({
      collection: RESERVATIONS_SLUG,
      depth: 1,
      id,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as null | Reservation
  if (!stay) throw stayNotFound()
  return stay
}

/**
 * Returns a stay as a line of the house's day at the check-in desk, its money
 * in the plugin's currency where it names none.
 */
const houseRow = (stay: Reservation, currency: string): HouseStayRow => {
  const agreed = stay.payment?.amountAgreed ?? 0
  const paid = stay.payment?.amountPaid ?? 0
  const room = typeof stay.resource === 'object' ? stay.resource : null
  const roomName = (room as null | { name?: unknown })?.name
  return {
    arrival: stay.startTime,
    checkedIn: stampOf(stay.checkedInAt, stay.checkedInBy),
    checkedOut: stampOf(stay.checkedOutAt, stay.checkedOutBy),
    currency: stay.payment?.currency ?? currency,
    departure: stay.endTime ?? stay.startTime,
    guestCount: stay.guestCount ?? 1,
    id: String(stay.id),
    name: guestName(stay),
    // A bank debit in progress is not owed; the line shows it is processing.
    owing:
      stay.payment?.status === 'processing' ? 0 : Math.max(0, agreed - paid),
    party: (stay.party ?? []).map((row) => row.name),
    paymentStatus: stay.payment?.status ?? 'none',
    room: room ? (typeof roomName === 'string' ? roomName : '') : null,
    status: stay.status ?? 'pending',
  }
}

/**
 * One house's day on its own clock (`day`, else today there): the stays
 * not yet in and due by then, a late one too; those in and leaving by
 * then, an overstay too; and those in and staying on. Pending stays are
 * among the arrivals, for the desk to see and send to the panel; a
 * cancelled, completed or missed one is on no list.
 */
export const houseDay = async ({
  day,
  houseId,
  now = new Date(),
  req,
}: {
  day?: null | string
  houseId: unknown
  now?: Date
  req: PayloadRequest
}): Promise<HouseDay> => {
  const house = await requireHouse(req, houseId)
  const today = dayInZone(now, house.timeZone)
  const asked = day && DAY.test(day) ? day : today
  // The query's window is the day with two days' slack each side, which
  // covers every zone; the lists are drawn on the house's own clock.
  const midnight = Date.parse(`${asked}T00:00:00.000Z`)
  const from = new Date(midnight - 2 * DAY_MS).toISOString()
  const to = new Date(midnight + 3 * DAY_MS).toISOString()
  const { docs } = await req.payload.find({
    collection: RESERVATIONS_SLUG,
    depth: 1,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { location: { equals: house.id } },
        {
          or: [
            {
              and: [
                { status: { equals: 'confirmed' } },
                { checkedInAt: { exists: true } },
                { checkedOutAt: { exists: false } },
              ],
            },
            {
              and: [
                { status: { in: blockingStatusesOf(req.payload) } },
                { checkedInAt: { exists: false } },
                { startTime: { less_than: to } },
                { endTime: { greater_than: from } },
              ],
            },
          ],
        },
      ],
    },
  })
  const lists: Pick<HouseDay, 'arriving' | 'leaving' | 'staying'> = {
    arriving: [],
    leaving: [],
    staying: [],
  }
  for (const stay of docs as Reservation[]) {
    const row = houseRow(stay, reservationOptions(req.payload).currency)
    const section = houseSectionOf(row, asked, house.timeZone)
    if (section) lists[section].push(row)
  }
  lists.arriving.sort((a, b) => a.arrival.localeCompare(b.arrival))
  lists.leaving.sort((a, b) => a.departure.localeCompare(b.departure))
  lists.staying.sort((a, b) => a.name.localeCompare(b.name))
  return { ...lists, day: asked, house }
}

/**
 * Returns the event a stay was booked with, through its registration, when it
 * was.
 */
const stayEvent = async (
  req: PayloadRequest,
  stay: Reservation,
): Promise<null | { title: string }> => {
  const registrationId = idOf(stay.registration)
  if (registrationId === undefined) return null
  const registration = (await req.payload
    .findByID({
      collection: REGISTRATIONS_SLUG,
      depth: 0,
      id: registrationId,
      overrideAccess: true,
      req,
      select: { event: true },
    })
    .catch(() => null)) as null | { event?: unknown }
  const eventId = idOf(registration?.event)
  if (eventId === undefined) return null
  const event = (await req.payload
    .findByID({
      collection: EVENTS_SLUG,
      depth: 0,
      id: eventId,
      overrideAccess: true,
      req,
      select: { title: true },
    })
    .catch(() => null)) as null | { title?: string }
  return event?.title ? { title: event.title } : null
}

/**
 * Returns the house check-in desk's view of one stay, for whoever works the
 * desk of its house: the stay's details, the guest's contact details, the
 * payment entries, the waiver as accepted and the event it came with. A stay at
 * another house answers 404, as an unknown one does.
 */
export const houseStay = async (
  req: PayloadRequest,
  id: number | string,
): Promise<HouseStay> => {
  requireHouseStaff(req)
  const stay = await readStay(req, id)
  const house = await requireHouse(req, idOf(stay.location))
  const member = typeof stay.customer === 'object' ? stay.customer : null
  return {
    ...houseRow(stay, reservationOptions(req.payload).currency),
    accounts: (stay.party ?? []).map((row) => accountNameOf(row.account)),
    email: member ? (member.email ?? null) : (stay.guest?.email ?? null),
    event: await stayEvent(req, stay),
    freeStay: Boolean(stay.freeStay),
    hosted: !stay.customer,
    house,
    payment: {
      agreed: stay.payment?.amountAgreed ?? 0,
      currency: currencyOf(stay.payment, req.payload),
      entries: [...(stay.payment?.entries ?? [])]
        .sort((a, b) => (a.receivedAt ?? '').localeCompare(b.receivedAt ?? ''))
        .map((entry, index) => ({
          amount: entry.amount,
          at: entry.receivedAt ?? '',
          by: userName(entry.enteredBy),
          id: entry.id ?? String(index),
          method: entry.method,
          reference: entry.reference ?? null,
        })),
      paid: stay.payment?.amountPaid ?? 0,
      settlement: stay.payment?.settlement ?? null,
      status: stay.payment?.status ?? 'none',
    },
    phone: member ? null : (stay.guest?.phone ?? null),
    purpose: stay.purpose
      ? { other: stay.purposeOther ?? null, value: stay.purpose }
      : null,
    travelNotes: stay.travelNotes ?? null,
    waiver: stay.waiverAccepted
      ? {
          at: stay.waiverAcceptedAt ?? '',
          by: userName(stay.waiverAcceptedBy) || guestName(stay),
        }
      : null,
    waiverAsked:
      idOf(stay.waiverSnapshot) !== undefined || Boolean(stay.waiverAccepted),
  }
}

/**
 * A house desk write on one stay: the caller's house checked first, then
 * the stay read again under its row lock, in a transaction of its own when
 * the request has none, so two phones at one house take turns.
 */
const onLockedStay = async <T>(
  req: PayloadRequest,
  id: number | string,
  write: (stay: Reservation, staff: User) => Promise<T>,
): Promise<T> => {
  const staff = requireHouseStaff(req)
  await requireHouse(req, idOf((await readStay(req, id)).location))
  return withTransaction(req, async () => {
    await lockRow(req, { collection: RESERVATIONS_SLUG, id }).catch(
      (error: unknown) => {
        throw error instanceof APIError && error.status === 404
          ? stayNotFound()
          : error
      },
    )
    const result = await write(await readStay(req, id), staff)
    return result
  })
}

/** The house desk's own write: after its gate, outside the rules that hold a guest. */
const writeStay = async (
  req: PayloadRequest,
  stay: Reservation,
  data: Record<string, unknown>,
): Promise<Reservation> =>
  (await req.payload.update({
    collection: RESERVATIONS_SLUG,
    context: { checkInWrite: true },
    data,
    depth: 0,
    id: stay.id,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })) as Reservation

const refuseUnlessOpen = (stay: Reservation) => {
  if (stay.checkedOutAt || stay.status === 'completed') {
    throw refuse(
      409,
      'reservation.refusals.house.closed',
      'This stay is closed already. Reload the page.',
    )
  }
}

/**
 * Records the guest's arrival with the time and the staff member. Only a
 * confirmed stay is checked in, since a pending one has no room yet; it is
 * confirmed in the admin panel.
 */
export const checkInStay = async (
  req: PayloadRequest,
  id: number | string,
): Promise<Reservation> =>
  onLockedStay(req, id, async (stay, staff) => {
    refuseUnlessOpen(stay)
    if (stay.status !== 'confirmed') {
      throw refuse(
        409,
        'reservation.refusals.house.notConfirmed',
        'Only a confirmed stay is checked in. Allocate a room and confirm it in the panel first.',
      )
    }
    if (stay.checkedInAt) {
      throw refuse(
        409,
        'reservation.refusals.house.alreadyIn',
        'This guest is checked in already. Reload the page.',
      )
    }
    return writeStay(req, stay, {
      checkedInAt: new Date().toISOString(),
      checkedInBy: staff.id,
    })
  })

/** Undoes an arrival recorded by mistake, while the stay is still open. */
export const undoStayCheckIn = async (
  req: PayloadRequest,
  id: number | string,
): Promise<Reservation> =>
  onLockedStay(req, id, async (stay) => {
    refuseUnlessOpen(stay)
    if (!stay.checkedInAt) {
      throw refuse(
        409,
        'reservation.refusals.house.notIn',
        'This guest is not checked in. Reload the page.',
      )
    }
    return writeStay(req, stay, { checkedInAt: null, checkedInBy: null })
  })

/**
 * The guest has left: the stay is `completed`, which closes it for good in
 * the stays plugin's machine, with the departure stamped. Only a guest
 * checked in is checked out; one who never came is marked as missed.
 */
export const checkOutStay = async (
  req: PayloadRequest,
  id: number | string,
): Promise<Reservation> =>
  onLockedStay(req, id, async (stay, staff) => {
    refuseUnlessOpen(stay)
    if (stay.status !== 'confirmed' || !stay.checkedInAt) {
      throw refuse(
        409,
        'reservation.refusals.house.notIn',
        'This guest is not checked in. Reload the page.',
      )
    }
    return writeStay(req, stay, {
      checkedOutAt: new Date().toISOString(),
      checkedOutBy: staff.id,
      status: 'completed',
    })
  })

/**
 * The guest never came: the stay is `no-show`, which closes it, from its
 * first day on the house's clock. Its money is left as it stands: nothing
 * is charged for not arriving.
 */
export const markStayMissed = async (
  req: PayloadRequest,
  id: number | string,
  now: Date = new Date(),
): Promise<Reservation> =>
  onLockedStay(req, id, async (stay) => {
    refuseUnlessOpen(stay)
    if (stay.status !== 'confirmed' || stay.checkedInAt) {
      throw refuse(
        409,
        'reservation.refusals.house.notMissable',
        'Only a confirmed stay whose guest has not come can be marked as missed.',
      )
    }
    const house = await requireHouse(req, idOf(stay.location))
    if (
      dayInZone(stay.startTime, house.timeZone) > dayInZone(now, house.timeZone)
    ) {
      throw refuse(
        409,
        'reservation.refusals.house.notDueYet',
        'This stay has not begun, so its guest cannot have missed it.',
      )
    }
    return writeStay(req, stay, { status: 'no-show' })
  })

/** What the desk recorded for one payment: the stay, and the gift beside it. */
export type RecordedStayPayment = {
  /** The part given beyond what was owing, recorded as a donation; 0 for none. */
  gift: number
  stay: Reservation
}

/**
 * Money taken at the house, as the event desk takes
 * it: one entry in the stay's ledger with the method, the moment, the
 * staff member and a reference, which a check must have; the amount paid
 * and `payment.status` follow (`derivePaymentStatus`). What is handed over
 * beyond what is owing is a gift: a donation from
 * the guest's account, recorded by the module that keeps donations, in the
 * same transaction. Where no module records gifts, or the guest has no
 * account, nothing beyond what is owing is taken. Nothing at all on a stay
 * cancelled or missed.
 */
export const recordStayPayment = async ({
  amount,
  id,
  method,
  reference,
  req,
}: {
  /** In the smallest unit of the stay's currency. */
  amount: number
  id: number | string
  method: CounterPaymentMethod
  reference?: string
  req: PayloadRequest
}): Promise<RecordedStayPayment> =>
  onLockedStay(req, id, async (stay, staff) => {
    if (stay.status === 'cancelled' || stay.status === 'no-show') {
      throw refuse(
        409,
        'reservation.refusals.house.noMoneyHere',
        'No payment can be recorded for a stay that was cancelled or missed.',
      )
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.amountInvalid',
        'The amount must be a whole number above zero.',
      )
    }
    if (paymentReferenceRequired(method) && !reference?.trim()) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.checkNumberNeeded',
        'A check needs its number.',
      )
    }
    // A bank debit in progress may still clear: taking the money at the
    // desk too would take it twice.
    if (stay.payment?.status === 'processing') {
      throw refuse(
        409,
        'reservation.refusals.paymentProcessing',
        'A payment for this stay is still being processed.',
      )
    }
    const currency = currencyOf(stay.payment, req.payload)
    const owing = Math.max(
      0,
      (stay.payment?.amountAgreed ?? 0) - (stay.payment?.amountPaid ?? 0),
    )
    const towardStay = Math.min(amount, owing)
    const gift = amount - towardStay
    const recordGift = giftRecorderOf(req.payload)
    if (gift > 0 && !recordGift) {
      if (owing === 0) {
        throw refuse(
          409,
          'reservation.refusals.house.nothingOwing',
          'Nothing is owing on this stay.',
        )
      }
      // The message names no amount; the desk's page shows it.
      throw refuse(
        400,
        'reservation.refusals.house.moreThanOwing',
        `Only ${formatAmount(owing, currency, formattingLocale('en', siteCountryOf(req.payload)))} is owing on this stay; record no more than that.`,
      )
    }
    const donor = idOf(stay.customer)
    if (gift > 0 && donor === undefined) {
      throw refuse(
        409,
        'reservation.refusals.house.giftNeedsAccount',
        'This guest has no account, so a gift cannot be recorded with their stay. Record what is owing here, and the gift as a donation in the panel.',
      )
    }
    const receivedAt = new Date().toISOString()
    const written =
      towardStay > 0
        ? await writeStay(req, stay, {
            payment: {
              entries: withPaymentEntry(stay.payment as never, {
                amount: towardStay,
                enteredBy: staff.id,
                method,
                receivedAt,
                reference: reference?.trim() || null,
                source: 'staff',
              }),
            },
          })
        : stay
    if (gift > 0 && recordGift && donor !== undefined) {
      const house = await requireHouse(req, idOf(stay.location))
      await recordGift({
        amount: gift,
        currency,
        donor,
        givenWith: `A stay at ${house.name}`,
        givenWithValue: await valueOfStay(req, stay),
        key: `house-desk:${String(stay.id)}:${receivedAt}`,
        location: idOf(stay.location) ?? null,
        method,
        receivedAt,
        reference: reference?.trim() || null,
        req,
      })
    }
    return { gift, stay: written }
  })
