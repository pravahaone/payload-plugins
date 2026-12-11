'use client'

import {
  skipToken,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query'

import { answered } from '@pravahaone/shared'

import {
  guestSuggestions,
  linkedRegistrationsOf,
  openEvents,
  registrationsOf,
} from '../../api/registrations'
import {
  linkedStaysOf,
  readVisitorStay,
  stayLocations,
  stayPricing,
  staysOf,
} from '../../api/stays'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../../slugs'

type UserId = number | string

/**
 * Reads a list the member keeps on screen and returns it with `refresh()`,
 * which reads it again after a change.
 */
const useList = <T>(queryKey: QueryKey, read: () => Promise<null | T[]>) => {
  const queryClient = useQueryClient()
  // A read the server did not answer keeps the list already shown.
  const { data } = useQuery({ queryFn: () => answered(read()), queryKey })
  return {
    list: data ?? null,
    refresh: () => queryClient.invalidateQueries({ queryKey }),
  }
}

/**
 * Returns the events open to registration, at depth 1, in `locale`: what the
 * registration form offers.
 */
export const useOpenEvents = (locale: string) =>
  useQuery({
    queryFn: () => answered(openEvents(locale)),
    queryKey: [`/${EVENTS_SLUG}`, 'open', locale],
  }).data ?? null

/**
 * Returns the member's registrations, latest first, in `locale`, and
 * `refresh()` for after a change.
 */
export const useRegistrations = (userId: UserId, locale: string) => {
  const { list, refresh } = useList(
    [`/${REGISTRATIONS_SLUG}`, userId, locale],
    () => registrationsOf(userId, locale),
  )
  return { refresh, registrations: list }
}

/**
 * Returns the people the signed-in member may add as guests; fetched only when
 * `asked`, and empty until the server answers.
 */
export const useGuestSuggestions = (asked: boolean) =>
  useQuery({
    queryFn: asked ? guestSuggestions : skipToken,
    queryKey: [`/${REGISTRATIONS_SLUG}/guest-suggestions`],
  }).data ?? []

/**
 * Returns the registrations others made with the member as a linked guest,
 * latest first, in `locale`.
 */
export const useLinkedRegistrations = (userId: UserId, locale: string) =>
  useList([`/${REGISTRATIONS_SLUG}`, 'linked', userId, locale], () =>
    linkedRegistrationsOf(userId, locale),
  ).list

/**
 * Returns the stays others made with the member as a linked guest, latest
 * first.
 */
export const useLinkedStays = (userId: UserId) =>
  useList([`/${RESERVATIONS_SLUG}`, 'linked', userId], () =>
    linkedStaysOf(userId),
  ).list

/**
 * Returns the member's stays, latest first, and `refresh()` for after a change.
 */
export const useStays = (userId: UserId) => {
  const { list, refresh } = useList([`/${RESERVATIONS_SLUG}`, userId], () =>
    staysOf(userId),
  )
  return { refresh, stays: list }
}

/**
 * Returns a visitor's stay, read with its link's key, with the house named in
 * `locale`; `failed` when the server refuses it, and `refresh()` for after a
 * change.
 */
export const useVisitorStay = (id: string, key: string, locale: string) => {
  const queryClient = useQueryClient()
  const queryKey = [`/${RESERVATIONS_SLUG}/${id}/view`, key, locale]
  const { data, isError } = useQuery({
    queryFn: () => answered(readVisitorStay(id, key, locale)),
    queryKey,
    // A key the server refused is not asked again; a network failure, which
    // `fetch` rejects with a `TypeError`, is.
    retry: (count, error) => error instanceof TypeError && count < 3,
  })
  return {
    failed: isError,
    refresh: () => queryClient.invalidateQueries({ queryKey }),
    stay: data ?? null,
  }
}

/** Returns the houses that take stays, with their stay types and prices. */
export const useStayLocations = () =>
  useQuery({
    queryFn: () => answered(stayLocations()),
    queryKey: [`/${RESERVATIONS_SLUG}/houses`],
  }).data ?? null

/**
 * Returns a stay type's price as a request quotes it, or the first active
 * type's; fetched only when `asked`, and `null` when none is priced.
 */
export const useStayPricing = ({
  asked,
  stayType,
}: {
  asked: boolean
  stayType?: null | number | string
}) => {
  const { data } = useQuery({
    queryFn: asked ? () => stayPricing({ stayType }) : skipToken,
    queryKey: [`/${RESERVATIONS_SLUG}/pricing`, stayType ?? null],
  })
  return asked ? (data ?? null) : null
}
