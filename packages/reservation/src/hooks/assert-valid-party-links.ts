import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'
import { createRefusalError } from '@pravahaone/shared/payload'

import { canActOnBooking } from '../access/predicates'
import { getReservationOptions } from '../options'

type Row = { account?: unknown }
type Booking = {
  customer?: unknown
  id: number | string
  party?: null | Row[]
}

/** Returns the ids of the accounts a party's entries link to, as strings. */
const getLinks = (rows: unknown): string[] =>
  (Array.isArray(rows) ? (rows as Row[]) : []).flatMap((row) => {
    const id = getId(row?.account)
    return id === undefined || id === null ? [] : [String(id)]
  })

/**
 * Refuses a member's save of their own booking that links a party member to
 * anyone but a person `relatedPeople` returns for them now, each person once
 * and never themselves (the booking counts them already). Only a new link is
 * checked: one kept from before stays after the relationship ends, as a record
 * of who came. Staff and the plugin's own writes pass.
 */
export const assertValidPartyLinks: CollectionBeforeChangeHook<
  Booking
> = async ({ data, originalDoc, req }) => {
  if (!data || !Array.isArray(data.party) || !req.user) return data
  const customer = getId(data.customer ?? originalDoc?.customer)
  if (customer === undefined || customer === null) return data
  if (String(customer) !== String(req.user.id)) return data
  if (canActOnBooking(req, { customer })) return data
  const links = getLinks(data.party)
  if (links.includes(String(customer))) {
    throw createRefusalError(
      400,
      'reservation.refusals.linkedYourself',
      'You are counted in your own booking already: remove the guest row that names you.',
    )
  }
  if (new Set(links).size !== links.length) {
    throw createRefusalError(
      400,
      'reservation.refusals.linkedTwice',
      'The same person is listed twice among your guests.',
    )
  }
  const before = new Set(getLinks(originalDoc?.party))
  const added = links.filter((id) => !before.has(id))
  if (added.length === 0) return data
  const related = new Set(
    (await getReservationOptions(req.payload).relatedPeople(req)).map(
      (person) => String(person.id),
    ),
  )
  if (added.some((id) => !related.has(id))) {
    throw createRefusalError(
      403,
      'reservation.refusals.notRelated',
      'A guest can be linked only to a person related to you. Add them by name instead.',
    )
  }
  return data
}
