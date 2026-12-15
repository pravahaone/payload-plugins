import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  requireValidGenders,
  getGenderOptions,
  type GenderOption,
} from '@pravahaone/payload-fields/gender'
import { resolveCurrencyCode } from '@pravahaone/payload-payment/lib'
import {
  defineOptionsStore,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

/**
 * The links the app adds to every ticket and registration email: where to
 * donate, as a path without a locale or an absolute URL.
 */
export type RegistrationLinks = { donate?: string }

/**
 * A permission the app gives: whether the request's user may do something,
 * answered at once from the user and the config, so the app can pass the same
 * function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * A permission answered by location: `true` everywhere, `false` nowhere, else
 * the locations' ids.
 */
export type ScopedPermission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean | readonly (number | string)[]

/**
 * A person a member may add to their booking by account: the account's id and
 * the name the booking keeps.
 */
export type BookablePerson = { id: number | string; name: string }

/**
 * A function that returns the people the request's signed-in member may add to
 * a booking by account; none for a visitor.
 */
export type RelatedPeople = (
  req: PayloadRequest,
) => Promise<readonly BookablePerson[]>

/**
 * The permissions for the plugin's staff work; required, as the staff access
 * of Payload's ecommerce plugin is.
 */
export type ReservationAccess = {
  /**
   * Whether the person may read and change any registration or stay, past
   * the self-service windows and capacity.
   */
  manageBookings: Permission
  /** Whether the person may confirm a stay at any location. */
  confirmStays: Permission
  /**
   * Where the person coordinates events: checks guests in, confirms over
   * capacity, and approves or vouches for a registration there.
   */
  coordinateEventsAt: ScopedPermission
  /**
   * Where the person coordinates stays: reads them, assigns their rooms and
   * confirms them, and checks guests in at the house's check-in desk.
   */
  coordinateStaysAt: ScopedPermission
  /**
   * Whether the person may create and change events: sessions, capacity,
   * prices, waiver and links.
   */
  manageEvents: Permission
  /**
   * Whether the person manages locations, as the location plugin's
   * `manageLocations` says; it lets them read a location's guest contact.
   */
  manageLocations: Permission
  /**
   * Whether the person manages what a stay is booked from: stay types, their
   * prices and waivers, rooms and schedules.
   */
  manageStaySetup: Permission
  /** Whether the person stays without charge; a coordinator still confirms. */
  stayWithoutCharge: Permission
  /**
   * Where the person checks guests in at events, narrowed by an event's
   * `checkInStaff`: who is registered, check-ins, money taken, walk-ins.
   */
  checkInGuestsAt: ScopedPermission
}

/**
 * A function that returns the email addresses to tell of something, read when
 * it happens; given the booking's location when it has one.
 */
export type Recipients = (args: {
  location?: null | number | string
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/**
 * The access in which nobody does the staff work: used where the plugin has not
 * run, and for a stays-only permission an app without stays left out.
 */
const NOBODY: ReservationAccess = {
  manageBookings: () => false,
  confirmStays: () => false,
  coordinateEventsAt: () => false,
  coordinateStaysAt: () => false,
  manageEvents: () => false,
  manageLocations: () => false,
  manageStaySetup: () => false,
  stayWithoutCharge: () => false,
  checkInGuestsAt: () => false,
}

/**
 * The app-wide booking deadlines, in hours. A location or an event may
 * override `selfServiceHours` (`resolveStayDeadlineHours`,
 * `resolveRegistrationDeadlineHours`).
 */
export type Deadlines = {
  /**
   * Hours after which a stay request nobody has confirmed lapses; `null` for
   * never.
   * @default null
   */
  pendingStayHours: null | number
  /**
   * Hours before a registration's start at which its reminder, with the
   * ticket, is emailed.
   * @default 48
   */
  reminderHoursBefore: number
  /**
   * Hours before a booking's start until which a guest may edit or cancel it
   * themselves.
   * @default 48
   */
  selfServiceHours: number
}

/**
 * An app's Apple Wallet pass type, as its developer account issued it; its
 * certificate and private key sign every pass.
 */
export type AppleWalletOptions = {
  /** The pass type's certificate, PEM. */
  certificate: string
  /** The certificate's private key, PEM. */
  key: string
  /** The key's passphrase, when it has one. */
  keyPassphrase?: string
  /** The pass type identifier, such as `pass.org.example.ticket`. */
  passTypeIdentifier: string
  /** The developer account's team identifier. */
  teamIdentifier: string
  /**
   * Apple's WWDR intermediate certificate, PEM, which a pass's signature
   * carries.
   * @default the G4 certificate the plugin ships (`APPLE_WWDR_G4`)
   */
  wwdr?: string
}

/**
 * An app's Google Wallet issuer and the service account it granted, whose key
 * signs the link a ticket is saved from.
 */
export type GoogleWalletOptions = {
  /** The Google Wallet issuer's id. */
  issuerId: string
  /** The service account's address and private key (PEM), from its JSON key. */
  serviceAccount: { clientEmail: string; privateKey: string }
}

/**
 * The phone wallets a ticket may be added to; one without settings is not
 * offered.
 */
export type WalletOptions = {
  /** Apple Wallet's settings; without them it is not offered. */
  apple?: AppleWalletOptions
  /** Google Wallet's settings; without them it is not offered. */
  google?: GoogleWalletOptions
  /**
   * A square SVG or PNG file on disk for the pass's icon and Google's logo.
   * @default `logo`
   */
  icon?: string
  /**
   * The organization's logo for the face of the pass: an SVG or PNG file on
   * disk.
   */
  logo?: string
}

/**
 * The permissions only stays need: an app without stays may leave them out, and
 * nobody holds them.
 */
export const STAYS_ONLY_PERMISSIONS = [
  'confirmStays',
  'coordinateStaysAt',
  'manageStaySetup',
  'stayWithoutCharge',
] as const satisfies readonly (keyof ReservationAccess)[]

type StaysOnlyPermission = (typeof STAYS_ONLY_PERMISSIONS)[number]

/**
 * Who is told what, by email address, given the booking's location: `bookings`
 * hears of a registration or booking to look after and is named by the check-in
 * desk as able to confirm; `stays` hears of a stay to confirm or one cancelled.
 * Each also hears of a dispute of a payment made toward its bookings. An empty
 * list tells nobody.
 */
type Notify = { bookings: Recipients; stays: Recipients }

/**
 * Whether stays, the house's check-in desk and a bed booked with an event are
 * offered (`stays`). With stays the app gives every permission and both
 * recipient lists; without, the stays-only permissions, `manageLocations` and
 * `notify.stays` may be left out, and a guest keeps their bookings.
 */
type StaysChoice =
  | { access: ReservationAccess; notify: Notify; stays: true }
  | {
      access: Omit<ReservationAccess, StaysOnlyPermission | 'manageLocations'> &
        Partial<
          Pick<ReservationAccess, StaysOnlyPermission | 'manageLocations'>
        >
      notify: Omit<Notify, 'stays'> & Partial<Pick<Notify, 'stays'>>
      /**
       * Whether stays are offered.
       * @default false
       */
      stays?: false
    }

/**
 * The plugin's options, set by the app and never read from the environment.
 * The payment processor and its webhook come from the payment plugin
 * (`@pravahaone/payload-payment`), which this plugin requires.
 */
export type ReservationOptions = StaysChoice & {
  /** The captcha check on visitors' registration and stay requests. */
  captcha?: {
    /**
     * The app's captcha check, given the token the page sent and the action
     * it was created for; `ok: false` refuses the request. Without it the
     * form is unchecked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * Minutes before a session that the desk may check people in, where the
   * event sets no `checkInOpensMinutesBefore` of its own.
   * @default 60
   */
  checkInOpensMinutesBefore?: number
  /**
   * The app's currency, as a three-letter ISO 4217 code in either case: what
   * a new price is in, and what a booking's money is shown in where its record
   * names none. An app with a store passes the store's code.
   * @default `'usd'`
   */
  currency?: string
  /** The app-wide deadlines; each defaults as {@link Deadlines} says. */
  deadlines?: Partial<Deadlines>
  /**
   * Whether the plugin adds its collections, fields and tasks alone, so the
   * database schema stays the same. It still clears guests' contact details
   * and an erased account's links, and does nothing else: no routes, mail,
   * other jobs' work, panels or other hooks on the app's collections.
   * @default false
   */
  disabled?: boolean
  /**
   * Whether a price paid now may invite a donation, charged with the booking
   * and recorded by a plugin that reads the checkout session's
   * `donationAmount`; without one the donation is recorded nowhere.
   * @default whether `@pravahaone/payload-donation` is among the plugins
   */
  donationsWithBookings?: boolean
  /** The links every ticket and registration email has besides the event's. */
  links?: RegistrationLinks
  /**
   * The most people one registration may bring, registrant included, where
   * the event sets none; `null` for no limit. Staff may exceed it with a
   * reason.
   * @default 10
   */
  largestParty?: null | number
  /**
   * The age below which a guest is a minor.
   * @default 18
   */
  ageOfMajority?: number
  /**
   * The genders a booking offers where it includes lodging; pass the profile
   * plugin's list.
   * @default the four built-in genders (`GENDER_OPTIONS`)
   */
  genders?: readonly GenderOption[]
  /**
   * The accounts a signed-in member may add to a registration or a stay,
   * offered as names and checked again when the booking is saved. Names from
   * the member's earlier bookings are offered anyway.
   * @default none
   */
  relatedPeople?: RelatedPeople
  /**
   * Overrides of the plugin's collections, slugs aside, including the four
   * that `payload-reserve` builds.
   */
  overrides?: {
    /** The `events` collection. */
    events?: CollectionOverride
    /** The stays collection (`reservations`). */
    reservations?: CollectionOverride
    /** The `registrations` collection. */
    registrations?: CollectionOverride
    /** A room's opening hours (`schedules`). */
    schedules?: CollectionOverride
    /** The rooms (`stay-rooms`). */
    stayRooms?: CollectionOverride
    /** The stay types (`stay-types`). */
    stayTypes?: CollectionOverride
    /** The frozen waiver wording (`waiver-snapshots`). */
    waiverSnapshots?: CollectionOverride
  }
  /** How long data that is not a record is kept. */
  retention?: {
    /**
     * Days after a booking ends that a hosted guest's email, phone and
     * address are cleared, keeping the name; `false` keeps them.
     * @default 365
     */
    hostedGuestContactDays?: false | number
  }
  /**
   * The app's collections the plugin reads, each by the content plugin's
   * default slug unless the app names another.
   */
  slugMap?: {
    /**
     * The albums that may name an event.
     * @default `'albums'`
     */
    albums?: CollectionSlug
    /**
     * The legal documents a waiver links to; without them no waiver is asked.
     * @default `'legal-documents'`
     */
    legalDocuments?: CollectionSlug
    /**
     * The uploads an event's image comes from.
     * @default `'media'`
     */
    media?: CollectionSlug
    /**
     * The posts that may name an event.
     * @default `'posts'`
     */
    posts?: CollectionSlug
    /**
     * The accounts guests, coordinators and check-in staff sign in as.
     * @default `'users'`
     */
    users?: CollectionSlug
  }
  /**
   * The phone wallets a ticket is offered to.
   * @default none
   */
  wallet?: WalletOptions
}

/** Every option with its default applied. */
export type ResolvedReservationOptions = {
  access: ReservationAccess
  captcha: { verify: NonNullable<ReservationOptions['captcha']>['verify'] }
  /**
   * Whether the app has the location plugin's `locations`, which a room and
   * an event may name.
   */
  places: boolean
  /**
   * Whether the app runs `@payloadcms/plugin-seo`, whose `meta` tab an event
   * then has.
   */
  seo: boolean
  /**
   * Whether the app has the legal documents a waiver links to; without them
   * no waiver is asked.
   */
  waivers: boolean
  /**
   * The app's country (`admin.custom.country`), else `US`, in which a guest's
   * address and phone are read.
   */
  country: string
  checkInOpensMinutesBefore: number
  currency: string
  deadlines: Deadlines
  donationsWithBookings: boolean
  largestParty: null | number
  links: RegistrationLinks
  ageOfMajority: number
  genders: readonly GenderOption[]
  notify: Notify
  overrides: NonNullable<ReservationOptions['overrides']>
  relatedPeople: RelatedPeople
  retention: { hostedGuestContactDays: false | number }
  slugMap: {
    albums: CollectionSlug
    legalDocuments: CollectionSlug
    media: CollectionSlug
    posts: CollectionSlug
    users: CollectionSlug
  }
  stays: boolean
  wallet: WalletOptions
}

export const DEFAULT_DEADLINES: Deadlines = {
  pendingStayHours: null,
  reminderHoursBefore: 48,
  selfServiceHours: 48,
}

const DEFAULT_AGE_OF_MAJORITY = 18

export const DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE = 60

/**
 * The longest stay a guest may request themselves, in nights; it also sets the
 * limit of `payload-reserve` for a flexible booking.
 */
export const LONGEST_STAY_NIGHTS = 30

export const DEFAULT_LARGEST_PARTY = 10

/**
 * Returns a whole number of people above zero, `null` for no limit, or the
 * default; throws on anything else, which stops the app from starting.
 */
const resolveLargestParty = (
  people: null | number | undefined,
): null | number => {
  if (people === undefined) return DEFAULT_LARGEST_PARTY
  if (people === null) return null
  if (!Number.isInteger(people) || people < 1) {
    throw new Error(
      `reservation: largestParty must be a whole number of people above zero, not ${String(people)}.`,
    )
  }
  return people
}

/**
 * Returns a whole number of minutes, zero or more, or the default; throws on
 * anything else, which stops the app from starting.
 */
const requireValidCheckInOpens = (minutes: number | undefined): number => {
  if (minutes === undefined) return DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new Error(
      `reservation: checkInOpensMinutesBefore must be a whole number of minutes, zero or more, not ${String(minutes)}.`,
    )
  }
  return minutes
}

/** Returns the options as the plugin uses them, each with its default. */
export const resolveReservationOptions = (
  options: Omit<ReservationOptions, 'access' | 'notify'> &
    Partial<Pick<ReservationOptions, 'access' | 'notify'>> = {},
): ResolvedReservationOptions => ({
  // Every permission defaults to nobody: an app passes its own, and an app
  // without stays may leave out the stays-only ones.
  access: Object.fromEntries(
    Object.entries(NOBODY).map(([name, nobody]) => [
      name,
      options.access?.[name as keyof ReservationAccess] ?? nobody,
    ]),
  ) as ReservationAccess,
  captcha: { verify: options.captcha?.verify },
  checkInOpensMinutesBefore: requireValidCheckInOpens(
    options.checkInOpensMinutesBefore,
  ),
  country: 'US',
  currency: resolveCurrencyCode('reservation', options.currency),
  deadlines: {
    pendingStayHours:
      options.deadlines?.pendingStayHours ?? DEFAULT_DEADLINES.pendingStayHours,
    reminderHoursBefore:
      options.deadlines?.reminderHoursBefore ??
      DEFAULT_DEADLINES.reminderHoursBefore,
    selfServiceHours:
      options.deadlines?.selfServiceHours ?? DEFAULT_DEADLINES.selfServiceHours,
  },
  donationsWithBookings: options.donationsWithBookings ?? false,
  largestParty: resolveLargestParty(options.largestParty),
  links: options.links ?? {},
  ageOfMajority: options.ageOfMajority ?? DEFAULT_AGE_OF_MAJORITY,
  genders: requireValidGenders(options.genders),
  notify: {
    bookings: options.notify?.bookings ?? (() => []),
    stays: options.notify?.stays ?? (() => []),
  },
  overrides: options.overrides ?? {},
  relatedPeople: options.relatedPeople ?? (() => Promise.resolve([])),
  retention: {
    hostedGuestContactDays: options.retention?.hostedGuestContactDays ?? 365,
  },
  // The plugin sets these three, and the country, from the app's config.
  places: true,
  seo: true,
  slugMap: {
    albums: options.slugMap?.albums ?? ('albums' as CollectionSlug),
    legalDocuments:
      options.slugMap?.legalDocuments ?? ('legal-documents' as CollectionSlug),
    media: options.slugMap?.media ?? ('media' as CollectionSlug),
    posts: options.slugMap?.posts ?? ('posts' as CollectionSlug),
    users: options.slugMap?.users ?? 'users',
  },
  stays: options.stays ?? false,
  waivers: true,
  wallet: options.wallet ?? {},
})

const KEY = 'pravaha.reservation'

/** The resolved options, kept on the config and never on a process global. */
export const reservationOptionsStore =
  defineOptionsStore<ResolvedReservationOptions>(KEY, () =>
    resolveReservationOptions(),
  )

/** Returns the plugin's resolved options; the defaults where it has not run. */
export const getReservationOptions = reservationOptionsStore.read

/**
 * Returns a price's or a booking's currency, or the plugin's where it names
 * none.
 */
export const getCurrency = (
  record: null | undefined | { currency?: null | string },
  source: Parameters<typeof getReservationOptions>[0],
): string => record?.currency || getReservationOptions(source).currency

/**
 * Returns the genders a booking offers, labelled in `locale`, for the booking
 * forms.
 */
export const getReservationGenderOptions = (
  source: Parameters<typeof getReservationOptions>[0],
  locale: string,
): { label: string; value: string }[] =>
  getGenderOptions(getReservationOptions(source).genders, locale)
