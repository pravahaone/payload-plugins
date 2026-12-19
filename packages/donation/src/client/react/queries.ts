'use client'

import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query'

import {
  fetchDonationLocations,
  fetchDonations,
  fetchLatestDonation,
  fetchIssuersByLocation,
  fetchRecurringDonations,
  fetchSiteName,
  fetchLetterVerification,
  fetchWaysToDonate,
} from '../../api/donations'

type UserId = number | string

/**
 * Returns the query of the active locations a donation may be for, named in
 * the page's language.
 */
export const useDonationLocations = (locale: string) =>
  useQuery({
    queryFn: () => fetchDonationLocations({ locale }),
    queryKey: ['/locations', 'donation-places', locale],
  })

/**
 * Returns the query of what the organization says of donating, for the chosen
 * location; the last answer stays on the page while the next one is read.
 */
export const useWaysToDonate = ({
  locale,
  location,
}: {
  locale: string
  location: null | string
}) =>
  useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => fetchWaysToDonate({ locale, location }),
    queryKey: ['/donations/ways-to-donate', locale, location],
  })

/**
 * Returns the query of the member's donations, newest first; nothing is asked
 * while there is no member.
 */
export const useDonations = (userId: undefined | UserId) =>
  useQuery({
    queryFn:
      userId === undefined ? skipToken : () => fetchDonations(String(userId)),
    queryKey: ['/donations', userId],
  })

/**
 * Returns the query of whether the member has a completed donation, and the
 * latest one's date.
 */
export const useLatestDonation = (userId: undefined | UserId) =>
  useQuery({
    queryFn:
      userId === undefined
        ? skipToken
        : () => fetchLatestDonation(String(userId)),
    queryKey: ['/donations', userId, 'latest'],
  })

/** Returns the query of the member's recurring donations, newest first. */
export const useRecurringDonations = (userId: undefined | UserId) =>
  useQuery({
    queryFn:
      userId === undefined
        ? skipToken
        : () => fetchRecurringDonations(String(userId)),
    queryKey: ['/recurring-donations', userId],
  })

/** Returns the query of whose letterhead each of the member's letters bears. */
export const useLetterIdentities = (userId: undefined | UserId) =>
  useQuery({
    queryFn: userId === undefined ? skipToken : fetchIssuersByLocation,
    queryKey: ['/donation-letters/identities', userId],
  })

/** Returns the query of the app's name, for the letters' wording. */
export const useSiteName = () =>
  useQuery({
    queryFn: fetchSiteName,
    queryKey: ['/globals/site-identity', 'site-name'],
  })

/** Returns the query of the server's answer for a code printed on a letter. */
export const useLetterVerification = (code: string) =>
  useQuery({
    queryFn: () => fetchLetterVerification(code),
    queryKey: ['/donation-letters/verify', code],
  })
