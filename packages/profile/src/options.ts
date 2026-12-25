import type { CaptchaOptions } from 'better-auth/plugins'
import { isSupportedCountry, type CountryCode } from 'libphonenumber-js'
import * as z from 'zod'

import type { PayloadRequest, Where } from 'payload'

import type { AddressComponent } from '@pravahaone/payload-fields/address'
import {
  requireValidGenders,
  getGenderOptions,
  type GenderOption,
} from '@pravahaone/payload-fields/gender'
import {
  HONORIFIC_PREFIX_OPTIONS,
  HONORIFIC_SUFFIX_OPTIONS,
  type HonorificOption,
} from '@pravahaone/payload-fields/name'
import {
  defineOptionsStore,
  type OptionsSource,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

import type { AvatarSources } from './lib/avatar-src'
import { requireValidTiers, type Tier } from './lib/tiers'

/**
 * A title a person may be addressed by: a lowercase code (`hon`), its English
 * label, and `staffOnly` when only staff may set it.
 */
export type Honorific = { label: string; staffOnly?: boolean; value: string }

/** The legal age thresholds for members, and whether a birthdate is asked. */
export type MemberPolicy = {
  /**
   * The age of full legal capacity. Below it an account is flagged as a
   * minor's (`restrictMinorAccounts`) and a guest counts as a child.
   * @default 18
   */
  ageOfMajority: number
  /**
   * Whether the profile asks for a birthdate. Needs `crypto.encryptionKeys`:
   * without them, saving a birthdate throws.
   * @default false
   */
  collectBirthdate: boolean
  /**
   * The youngest age the app accepts a member at: stated at sign-up, and a
   * birthdate under it is refused. 13 suits an app that serves only the
   * United States.
   * @default 16
   */
  minimumAge: number
  /**
   * Whether a birthdate under `ageOfMajority` flags the account as a minor's
   * (`minorRestrictedAt`), or is only stored.
   * @default true
   */
  restrictMinorAccounts: boolean
}

/** The member policy where the app sets none. */
export const memberPolicyDefaults: MemberPolicy = {
  ageOfMajority: 18,
  collectBirthdate: false,
  minimumAge: 16,
  restrictMinorAccounts: true,
}

/**
 * A permission the app gives, answered synchronously from the request, so it
 * also serves as a Payload `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * Who may read and change other people's accounts. Required; a member's
 * access to their own record does not depend on it.
 */
export type ProfileAccess = {
  /**
   * Whether the request's person may change what proves who another person
   * is and how they sign in, and read sign-in records.
   */
  manageCredentials: Permission
  /**
   * Whether the request's person may correct another person's record (name,
   * addresses, phones), but not what proves who they are.
   */
  updateUsers: Permission
  /** Whether the request's person may erase an account for good. */
  eraseUsers: Permission
  /**
   * Whether the request's person may write and read notes and documents
   * about people, and resend a verification email.
   */
  writeUserRecords: Permission
  /**
   * Whether the request's person may delete a note or a document, change a
   * colleague's note, and delete merge requests.
   */
  manageUserRecords: Permission
  /**
   * Whether the request's person may memorialize the account of someone who
   * has died.
   */
  memorializeUsers: Permission
  /**
   * Whether the request's person may start, carry out and cancel a merge of
   * two accounts that belong to one person.
   */
  mergeUsers: Permission
  /** Whether the request's person may read another person's whole record. */
  readUsers: Permission
  /**
   * Whether the request's person may move one person's records to another
   * account.
   */
  reassignUserRecords: Permission
}

/** The access that grants nobody anything, where the plugin has not run. */
const NOBODY: ProfileAccess = {
  manageCredentials: () => false,
  updateUsers: () => false,
  eraseUsers: () => false,
  writeUserRecords: () => false,
  manageUserRecords: () => false,
  memorializeUsers: () => false,
  mergeUsers: () => false,
  readUsers: () => false,
  reassignUserRecords: () => false,
}

/**
 * The plugin's options, set by the app; the plugin reads no environment
 * variable.
 */
export type ProfileOptions = {
  /** Who does the staff work on people's accounts. */
  access: ProfileAccess
  /**
   * Whether the plugin is off. Its collections, fields and job tasks stay,
   * so the schema stays the same, and so does the erasure of closed
   * accounts and expired data. Nobody can sign in: Better Auth is not
   * mounted, and Payload's password sign-in stays off. No other endpoint,
   * start-up step, admin view or email on a write runs.
   * @default false
   */
  disabled?: boolean
  /**
   * Where a member's picture may come from. With every source off, a member
   * shows the generated avatar: their initials on a color. With several on,
   * an uploaded picture comes first, then a social sign-in's, then Gravatar.
   */
  avatars?: {
    /**
     * Whether a member shows their Gravatar, which sends a hash of their
     * address and the viewer's IP address to Gravatar. Where the app sets no
     * `admin.avatar`, it also sets the admin panel's account picture.
     * @default false
     */
    gravatar?: boolean
    /**
     * Whether a member shows the picture a social sign-in gave, such as
     * their Google profile photo. The viewer's browser loads it from the
     * provider, which receives the viewer's IP address.
     * @default false
     */
    social?: boolean
    /**
     * Whether a member may upload a picture, and shows it. It is kept on the
     * account, as a small image in the `image` field. When off, a new one is
     * refused, and one already stored is kept but not shown.
     * @default false
     */
    upload?: boolean
  }
  /** Better Auth's settings: its URL, secret, origins, messages and checks. */
  auth?: {
    /**
     * The origin of the links in auth emails. Without it the links are
     * relative, and a warning is logged at start-up.
     */
    baseUrl?: string
    /**
     * Better Auth's secret. Without it, Better Auth reads `BETTER_AUTH_SECRET`
     * itself, and refuses its placeholder secret in production.
     */
    secret?: string
    /**
     * The app's other origins that Better Auth accepts, such as a preview
     * deployment's address.
     * @default []
     */
    trustedOrigins?: readonly string[]
    /**
     * Better Auth's error messages by Payload language code (error code to
     * message), merged over its own dictionaries.
     * @default {}
     */
    translations?: Readonly<Record<string, Record<string, string>>>
    /**
     * Whether a new password is also checked against Have I Been Pwned (the
     * first five characters of its SHA-1 are sent). With `true`, a check that
     * fails or takes more than five seconds refuses the request, asking the
     * person to try again later; with `'bestEffort'`, the password is
     * accepted then and the failure logged.
     * @default false
     */
    breachedPasswords?: boolean | 'bestEffort'
    /**
     * Where Better Auth reads the visitor's IP address for its rate limits and
     * sessions (its `advanced.ipAddress`). Without it, or with empty lists,
     * Better Auth's default applies: one address in `x-forwarded-for`.
     */
    ipAddress?: {
      /** The request headers the address is read from. */
      ipAddressHeaders?: readonly string[]
      /**
       * The proxies, as IP addresses or CIDR ranges, that a forwarded
       * header may end with.
       */
      trustedProxies?: readonly string[]
    }
  }
  /**
   * Overrides for the collections the plugin adds: any setting but the slug,
   * and the fields as a function of the plugin's. The `users` collection is
   * changed in the app's own config.
   */
  overrides?: {
    /** The override for the `pending-email-links` collection. */
    pendingEmailLinks?: CollectionOverride
    /** The override for the `user-documents` collection. */
    userDocuments?: CollectionOverride
    /** The override for the `user-journal` collection. */
    userJournal?: CollectionOverride
    /** The override for the `user-merge-requests` collection. */
    userMergeRequests?: CollectionOverride
    /** The override for the `user-notes` collection. */
    userNotes?: CollectionOverride
  }
  /** The documents staff upload for members (`user-documents`). */
  documents?: {
    /**
     * The folder Payload's local storage keeps them in; a storage adapter
     * replaces it.
     * @default 'user-documents'
     */
    staticDir?: string
  }
  /**
   * Better Auth's captcha plugin options, with the app's provider. `endpoints`
   * defaults to sign-up alone, as the admin panel's login sends no token;
   * `/which-address` is checked whatever it lists. Without it, neither has a
   * captcha.
   */
  captcha?: CaptchaOptions
  /** The encryption of a member's birthdate. */
  crypto?: {
    /**
     * The keys for Payload's `encrypt`: the first encrypts, and every one
     * decrypts. Without one, saving a birthdate throws.
     * @default []
     */
    encryptionKeys?: readonly string[]
  }
  /**
   * The genders a member may give on their profile. Pass the reservation
   * plugin the same list, so a booking offers what the profile does.
   * @default GENDER_OPTIONS
   */
  genders?: readonly GenderOption[]
  /**
   * The titles a person may be addressed by, in place of the built-in ones
   * (spread `HONORIFIC_PREFIX_OPTIONS` in to keep them). An empty list or a
   * repeated code throws at start-up; a `staffOnly` one is set by staff.
   * @default HONORIFIC_PREFIX_OPTIONS
   */
  honorifics?: readonly Honorific[]
  /**
   * The suffixes a name may end with, in place of Jr, Sr and PhD; checked
   * at start-up as `honorifics` are.
   * @default HONORIFIC_SUFFIX_OPTIONS
   */
  honorificSuffixes?: readonly HonorificOption[]
  /**
   * How members' age is collected and acted on; a property left out keeps
   * its default.
   * @default memberPolicyDefaults
   */
  memberPolicy?: Partial<MemberPolicy>
  /**
   * The app's collections whose rows a person holds by their email address.
   * When an account verifies an address, the rows at that address that no
   * account holds yet are linked to it.
   * @default []
   */
  records?: readonly RecordsByAddress[]
  /**
   * The standings a person may hold (member, volunteer, coordinator), set by
   * staff who edit people, each with an optional `parent` it implies. With
   * none, the users collection has no tiers field.
   * @default []
   */
  tiers?: readonly Tier[]
  /**
   * The name a member is shown for each kind of record, by
   * `collection.field`: a plural message key of the app's. The plugin names
   * its own.
   */
  recordLabels?: Readonly<Record<string, string>>
  /**
   * The records kept about a person rather than held by them, by
   * `collection.field`: moved on a merge, and never counted as held. The
   * plugin adds its own.
   */
  incidentalRecords?: readonly string[]
  /**
   * What happens to a closed account: how long it can be restored, and its
   * erasure after that.
   */
  recovery?: {
    /**
     * Whether a daily task erases a closed account once its window ends.
     * @default true
     */
    eraseAfterWindow?: boolean
    /**
     * How many days before the erasure the account is emailed a warning; 0
     * sends none.
     * @default 7
     */
    warningDays?: number
    /**
     * How long, in days, a closed account and the address it gave up can be
     * restored.
     * @default 30
     */
    windowDays?: number
  }
  /** What sign-up asks for and where a member lands after it. */
  signup?: {
    /**
     * Where a signed-in member with nowhere more specific to go lands,
     * without a locale (`/account`); `''` is the locale's home page.
     * @default ''
     */
    defaultPostLoginPath?: string
    /**
     * The time zone a new account gets when none was captured; without it,
     * none is set.
     */
    defaultTimezone?: string
    /**
     * Whether sign-up demands a first name.
     * @default false
     */
    requireFirstName?: boolean
  }
  /**
   * Google's place search and Address Validation on a member's addresses,
   * with the app's browser key; without a key, neither shows. `search` and
   * `check` put the app's own admin component in place of Google's search
   * above each address or its check below it, each on its own.
   */
  address?: {
    /** The app's own check below each address, which records a verdict. */
    check?: AddressComponent
    /** Google's place search and Address Validation. */
    google?: {
      /** The browser API key; without it, neither shows. */
      apiKey?: string
      /**
       * Whether Address Validation also runs USPS CASS on a US or Puerto Rico
       * address.
       * @default false
       */
      uspsCass?: boolean
    }
    /** The app's own search above each address, which fills its parts. */
    search?: AddressComponent
  }
  /** Facts about the app that the account screens need. */
  site?: {
    /**
     * The country, as an ISO code, a phone number is read in when it names
     * none, and that a new address starts in. A code the phone library does
     * not know is read as `US`.
     * @default the app's country (`admin.custom.country`), else `'US'`
     */
    defaultCountry?: string
  }
  /**
   * The ways in the site offers, each on unless set to `false`. The server
   * and the sign-in screens read the same resolved values. A way that is off
   * is not counted for an account that already holds it. Google and Apple
   * are on when `social` gives their credentials. A set-up nobody could
   * join is refused at start-up: no password, no emailed link and no
   * Google, or no password with neither the emailed link nor the code.
   */
  signIn?: {
    /**
     * Whether a person signs in with a code emailed to them. A code never
     * makes an account.
     * @default true
     */
    emailCode?: boolean
    /**
     * Whether a person signs in, and signs up with no password, by a link
     * emailed to them.
     * @default true
     */
    emailLink?: boolean
    /**
     * Whether a member may add a passkey and sign in with it. Off, the
     * passkeys already stored stay in the database and are not used. An
     * object leaves it on and sets its `rpID`.
     * @default true
     */
    passkey?:
      | boolean
      | {
          /**
           * The domain passkeys are bound to: the host of `auth.baseUrl` or a
           * parent domain of it, such as `example.org` for
           * `www.example.org`. It needs `auth.baseUrl`, and any other domain
           * stops the start. A passkey works only under the domain it was made
           * for: set this before members add passkeys, since a later change
           * leaves the stored ones unusable.
           * @default the host of `auth.baseUrl`
           */
          rpID?: string
        }
    /**
     * Whether a person signs up and signs in with a password, and may set
     * or reset one.
     * @default true
     */
    password?: boolean
  }
  /** Two-step verification, the same for every account. */
  twoFactor?: {
    /**
     * The two-step verification policy. With `'voluntary'`, a person turns it
     * on if they wish. With `'mandatory'`, every account has it on from the
     * moment it is created (an existing one at its next password sign-in), with
     * the emailed code where it has set up nothing better, and nobody can turn
     * it off.
     * @default 'voluntary'
     */
    mode?: 'mandatory' | 'voluntary'
    /**
     * Whether an account with a passkey or an authenticator app is still
     * offered an emailed or texted code, and opened by an emailed link. The
     * mailbox alone then opens any account again.
     * @default false
     */
    emailAndTextFallback?: boolean
  }
  /** Text messages the plugin sends: phone verification and texted codes. */
  sms?: {
    /**
     * How long a texted code that verifies a phone number stays valid, in
     * seconds: a whole number from 60 to 3600. The text that carries the code
     * names this time in whole minutes, rounded down. The texted second-step
     * code of a sign-in is Better Auth's and keeps its own life.
     * @default 300
     */
    codeExpiresIn?: number
    /**
     * The text of your consent box for text messages, by locale. When a
     * member ticks the box, the phone row stores that, the time, and the text
     * in the locale the page sent (`phones.smsConsent`). When left out, no new
     * consent is recorded.
     */
    consent?: {
      /** The words beside the box, by locale code: `{ en: '...' }`. */
      words: Record<string, string>
    }
    /**
     * The countries, as ISO codes, whose numbers the app texts; a number
     * elsewhere is not texted. Set the same list at the SMS provider.
     * @default [site.defaultCountry]
     */
    countries?: readonly string[]
  }
  /** Social sign-in providers; a provider with both values is offered. */
  social?: {
    /**
     * Sign in with Apple: the app's client id and secret. A member may keep
     * their address private with Apple, and mail to such an address goes
     * through Apple's relay, which refuses a sending domain that is not
     * registered with Apple. `relayRegistered: true` says the app's sending
     * domain is registered, and ends the start-up warning.
     */
    apple?: {
      clientId: string
      clientSecret: string
      relayRegistered?: boolean
    }
    /** Sign in with Google: the app's client id and secret. */
    google?: { clientId: string; clientSecret: string }
  }
}

/**
 * A collection of the app's whose rows a person holds by their address: the
 * field the address is in, a dotted path where it is in a group, and the
 * relationship to the accounts that links a row to one. `where` narrows the
 * rows an address claims. A collection the app does not have is skipped, so
 * one list serves every app.
 */
export type RecordsByAddress = {
  collection: string
  email: string
  link: string
  where?: Where
}

/** Every option with its default applied. */
export type ResolvedProfileOptions = {
  access: ProfileAccess
  disabled: boolean
  avatars: AvatarSources
  address: {
    check?: AddressComponent
    google: { apiKey?: string; uspsCass: boolean }
    search?: AddressComponent
  }
  auth: {
    baseUrl: string | undefined
    passkeyRpID: string | undefined
    secret: string | undefined
    translations: Readonly<Record<string, Record<string, string>>>
    trustedOrigins: readonly string[]
    breachedPasswords: boolean | 'bestEffort'
    ipAddress: { ipAddressHeaders?: string[]; trustedProxies?: string[] }
  }
  captcha: CaptchaOptions | undefined
  overrides: NonNullable<ProfileOptions['overrides']>
  crypto: { encryptionKeys: readonly string[] }
  genders: readonly GenderOption[]
  honorifics: readonly Honorific[]
  honorificSuffixes: readonly HonorificOption[]
  memberPolicy: MemberPolicy
  records: readonly RecordsByAddress[]
  recordLabels: Readonly<Record<string, string>>
  incidentalRecords: readonly string[]
  recovery: {
    eraseAfterWindow: boolean
    warningDays: number
    windowDays: number
  }
  signup: {
    defaultPostLoginPath: string
    defaultTimezone: string | undefined
    requireFirstName: boolean
  }
  signIn: {
    emailCode: boolean
    emailLink: boolean
    passkey: boolean
    password: boolean
  }
  site: { defaultCountry: CountryCode }
  sms: {
    codeExpiresIn: number
    consent: undefined | { words: Record<string, string> }
    countries: readonly CountryCode[]
  }
  social: NonNullable<ProfileOptions['social']>
  tiers: readonly Tier[]
  twoFactor: { emailAndTextFallback: boolean; mode: 'mandatory' | 'voluntary' }
}

const DEFAULT_RECOVERY_WINDOW_DAYS = 30
const DEFAULT_ERASURE_WARNING_DAYS = 7

/** Returns `days` if it is a finite number of zero or more, else `fallback`. */
const daysOr = (days: number | undefined, fallback: number): number =>
  typeof days === 'number' && Number.isFinite(days) && days >= 0
    ? days
    : fallback

/** What a member's own documents are called among their records. */
const OWN_RECORD_LABELS = {
  'user-documents.owner': 'profile.records.documents',
}

/**
 * The records the plugin keeps about a person: the journal, staff notes and
 * a sign-in factor.
 */
const OWN_INCIDENTAL_RECORDS = [
  'twoFactors.user',
  'user-journal.user',
  'user-notes.user',
]

/**
 * Returns the app's titles or suffixes, and throws on an empty list, a bad
 * code or label, or a repeated code.
 */
const requireValidHonorifics = <Option extends HonorificOption>(
  option: 'honorifics' | 'honorificSuffixes',
  list: readonly Option[],
): readonly Option[] => {
  if (list.length === 0) {
    throw new Error(`${option}: give at least one, or leave the option out`)
  }
  const taken = new Set<string>()
  for (const { label, value } of list) {
    if (!/^[a-z][a-z0-9-]*$/.test(value) || !label?.trim()) {
      throw new Error(
        `${option}: "${value}" needs a lowercase code and a label`,
      )
    }
    if (taken.has(value)) {
      throw new Error(`${option}: "${value}" is given twice`)
    }
    taken.add(value)
  }
  return list
}

// An HTTP header name, which `Headers.get` throws on otherwise.
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/

/**
 * Returns whether `entry` is an IP address or `address/prefix`, as Better
 * Auth's `trustedProxies` takes it.
 */
const isAddressOrRange = (entry: string): boolean => {
  const slash = entry.lastIndexOf('/')
  const address = slash === -1 ? entry : entry.slice(0, slash)
  const v4 = z.ipv4().safeParse(address).success
  if (!v4 && !z.ipv6().safeParse(address).success) return false
  if (slash === -1) return true
  const prefix = entry.slice(slash + 1)
  // An IPv4-mapped IPv6 range passes up to /128, though Better Auth ignores
  // one longer than /32.
  return /^\d+$/.test(prefix) && Number(prefix) <= (v4 ? 32 : 128)
}

/**
 * Returns where the visitor's IP address is read, and throws on a header that
 * is not a header name or a proxy that is not an address or a range: Better
 * Auth skips such a proxy, and every visitor would share one rate-limit
 * count. Empty lists are left out, so Better Auth's default applies.
 */
const requireValidIpAddressOptions = ({
  ipAddressHeaders = [],
  trustedProxies = [],
}: NonNullable<NonNullable<ProfileOptions['auth']>['ipAddress']> = {}) => {
  for (const header of ipAddressHeaders) {
    if (!HEADER_NAME.test(header)) {
      throw new Error(
        `auth.ipAddress.ipAddressHeaders: "${header}" is not a header name`,
      )
    }
  }
  for (const proxy of trustedProxies) {
    if (!isAddressOrRange(proxy)) {
      throw new Error(
        `auth.ipAddress.trustedProxies: "${proxy}" is not an IP address or CIDR range`,
      )
    }
  }
  return {
    ...(ipAddressHeaders.length > 0
      ? { ipAddressHeaders: [...ipAddressHeaders] }
      : {}),
    ...(trustedProxies.length > 0
      ? { trustedProxies: [...trustedProxies] }
      : {}),
  }
}

/**
 * Returns the member policy, and throws on an age that is not a whole number
 * of years.
 */
const requireValidMemberPolicy = (policy: MemberPolicy): MemberPolicy => {
  for (const key of ['ageOfMajority', 'minimumAge'] as const) {
    if (!Number.isInteger(policy[key]) || policy[key] < 0) {
      throw new Error(
        `memberPolicy.${key}: expected a whole number of years, got ${policy[key]}`,
      )
    }
  }
  return policy
}

/** Returns `code` in upper case if the phone library knows it, else `'US'`. */
const supportedCountry = (code: string | undefined): CountryCode => {
  const upper = code?.trim().toUpperCase()
  return upper && isSupportedCountry(upper) ? upper : 'US'
}

/**
 * Returns the countries texts go to, and throws on a code the phone library
 * does not know.
 */
/**
 * Returns the ways in, each on unless set off, or throws for a set-up nobody
 * could join. A password, an emailed link, Google and Apple make an
 * account; the emailed code and a passkey only open one. With no password,
 * an account also needs the emailed link or the code: its address is then
 * its one way back in.
 */
const requireJoinableSignIn = (
  signIn: ProfileOptions['signIn'] = {},
  social: ProfileOptions['social'] = {},
): ResolvedProfileOptions['signIn'] => {
  const ways = {
    emailCode: signIn.emailCode ?? true,
    emailLink: signIn.emailLink ?? true,
    passkey: (signIn.passkey ?? true) !== false,
    password: signIn.password ?? true,
  }
  if (!ways.password && !ways.emailLink && !social.google && !social.apple) {
    throw new Error(
      'signIn: nobody could join; turn on `signIn.password` or `signIn.emailLink`, or give `social.google` or `social.apple`',
    )
  }
  if (!ways.password && !ways.emailLink && !ways.emailCode) {
    throw new Error(
      'signIn: with `signIn.password` off, turn on `signIn.emailLink` or `signIn.emailCode`; an account needs a way in through its address',
    )
  }
  return ways
}

/**
 * Returns the domain passkeys are bound to, or undefined where the app names
 * none and Better Auth takes the host of `baseUrl`. Throws on a domain that
 * is not that host or a parent domain of it: a browser makes and offers a
 * passkey only under the page's own host or a parent of it.
 */
const requirePasskeyRpID = (
  passkey: NonNullable<ProfileOptions['signIn']>['passkey'],
  baseUrl: string | undefined,
): string | undefined => {
  // In small letters, as `URL` gives the host it is checked against.
  const rpID =
    typeof passkey === 'object' ? passkey.rpID?.trim().toLowerCase() : undefined
  if (!rpID) return undefined
  if (!baseUrl) {
    throw new Error(
      'signIn.passkey.rpID: set `auth.baseUrl` too; the domain is checked against its host',
    )
  }
  const host = new URL(baseUrl).hostname
  if (rpID !== host && !(rpID.includes('.') && host.endsWith(`.${rpID}`))) {
    throw new Error(
      `signIn.passkey.rpID: "${rpID}" is not the host of \`auth.baseUrl\` (${host}) or a parent domain of it`,
    )
  }
  return rpID
}

/**
 * Returns the consent box's words with empty ones left out, or undefined
 * where the app asks for no consent. Throws where it asks with no words.
 */
const requireConsentWords = (
  consent: NonNullable<ProfileOptions['sms']>['consent'],
): ResolvedProfileOptions['sms']['consent'] => {
  if (!consent) return undefined
  const words = Object.fromEntries(
    Object.entries(consent.words ?? {})
      .map(([locale, text]) => [locale, text.trim()] as const)
      .filter(([, text]) => text),
  )
  if (Object.keys(words).length === 0) {
    throw new Error(
      'sms.consent.words: give the words of the consent box for at least one locale',
    )
  }
  return { words }
}

/**
 * Returns how long a texted verification code stays valid, in seconds, and
 * throws on a value that is not a whole number from 60 to 3600.
 */
const requireValidCodeLife = (seconds = 300): number => {
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > 3600) {
    throw new Error(
      `sms.codeExpiresIn: ${seconds} is not a whole number of seconds from 60 to 3600`,
    )
  }
  return seconds
}

const requireValidSmsCountries = (
  countries: readonly string[] | undefined,
  fallback: CountryCode,
): readonly CountryCode[] =>
  (countries ?? [fallback]).map((code) => {
    const upper = code.trim().toUpperCase()
    if (!isSupportedCountry(upper)) {
      throw new Error(`sms.countries: "${code}" is not a country code`)
    }
    return upper
  })

/**
 * Returns the options as the plugin uses them: each with its default, and
 * the app's country (`siteCountry`) where `site.defaultCountry` is not given.
 */
export const resolveProfileOptions = (
  options: Omit<ProfileOptions, 'access'> & { access?: ProfileAccess } = {},
  siteCountry?: string,
): ResolvedProfileOptions => ({
  // Only `DEFAULTS` is resolved without it; the app always passes `access`.
  access: options.access ?? NOBODY,
  disabled: options.disabled ?? false,
  avatars: {
    gravatar: options.avatars?.gravatar ?? false,
    social: options.avatars?.social ?? false,
    upload: options.avatars?.upload ?? false,
  },
  address: {
    check: options.address?.check,
    google: {
      apiKey: options.address?.google?.apiKey?.trim() || undefined,
      uspsCass: options.address?.google?.uspsCass ?? false,
    },
    search: options.address?.search,
  },
  auth: {
    baseUrl: options.auth?.baseUrl?.trim() || undefined,
    passkeyRpID: requirePasskeyRpID(
      options.signIn?.passkey,
      options.auth?.baseUrl?.trim() || undefined,
    ),
    secret: options.auth?.secret?.trim() || undefined,
    translations: options.auth?.translations ?? {},
    trustedOrigins: options.auth?.trustedOrigins ?? [],
    breachedPasswords: options.auth?.breachedPasswords ?? false,
    ipAddress: requireValidIpAddressOptions(options.auth?.ipAddress),
  },
  captcha: options.captcha,
  overrides: options.overrides ?? {},
  crypto: { encryptionKeys: options.crypto?.encryptionKeys ?? [] },
  genders: requireValidGenders(options.genders),
  honorifics: requireValidHonorifics<Honorific>(
    'honorifics',
    options.honorifics ?? HONORIFIC_PREFIX_OPTIONS,
  ),
  honorificSuffixes: requireValidHonorifics<HonorificOption>(
    'honorificSuffixes',
    options.honorificSuffixes ?? HONORIFIC_SUFFIX_OPTIONS,
  ),
  memberPolicy: requireValidMemberPolicy({
    ...memberPolicyDefaults,
    ...options.memberPolicy,
  }),
  records: options.records ?? [],
  recordLabels: { ...OWN_RECORD_LABELS, ...options.recordLabels },
  incidentalRecords: [
    ...OWN_INCIDENTAL_RECORDS,
    ...(options.incidentalRecords ?? []),
  ],
  recovery: {
    eraseAfterWindow: options.recovery?.eraseAfterWindow ?? true,
    warningDays: daysOr(
      options.recovery?.warningDays,
      DEFAULT_ERASURE_WARNING_DAYS,
    ),
    windowDays: daysOr(
      options.recovery?.windowDays,
      DEFAULT_RECOVERY_WINDOW_DAYS,
    ),
  },
  signup: {
    defaultPostLoginPath: options.signup?.defaultPostLoginPath ?? '',
    defaultTimezone: options.signup?.defaultTimezone || undefined,
    requireFirstName: options.signup?.requireFirstName ?? false,
  },
  signIn: requireJoinableSignIn(options.signIn, options.social),
  site: {
    defaultCountry: supportedCountry(
      options.site?.defaultCountry ?? siteCountry,
    ),
  },
  sms: {
    codeExpiresIn: requireValidCodeLife(options.sms?.codeExpiresIn),
    consent: requireConsentWords(options.sms?.consent),
    countries: requireValidSmsCountries(
      options.sms?.countries,
      supportedCountry(options.site?.defaultCountry ?? siteCountry),
    ),
  },
  social: {
    ...(options.social?.google ? { google: options.social.google } : {}),
    ...(options.social?.apple ? { apple: options.social.apple } : {}),
  },
  tiers: requireValidTiers(options.tiers),
  twoFactor: {
    emailAndTextFallback: options.twoFactor?.emailAndTextFallback ?? false,
    mode: options.twoFactor?.mode === 'mandatory' ? 'mandatory' : 'voluntary',
  },
})

const KEY = 'pravaha.profile'

/** Every option at its default: what is read where the plugin has not run. */
const DEFAULTS = resolveProfileOptions()

/**
 * Anything that holds the config: the config itself, sanitized or not, or the
 * Payload instance.
 */
export type ProfileOptionsSource = OptionsSource

/** Returns the resolved options, on the config, never a process global. */
export const profileOptionsStore = defineOptionsStore<ResolvedProfileOptions>(
  KEY,
  () => DEFAULTS,
)

/** Returns the plugin's resolved options; the defaults where it has not run. */
export const getProfileOptions = profileOptionsStore.read

/** Returns the titles the app offers: its own, or the built-in ones. */
export const getHonorificPrefixOptions = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => getProfileOptions(source).honorifics

/** Returns the suffixes the app offers: its own, or the built-in ones. */
export const getHonorificSuffixOptions = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => getProfileOptions(source).honorificSuffixes

/**
 * Returns the genders a member may give, labeled in `locale`, for the account
 * page.
 */
export const getProfileGenderOptions = (
  source: ProfileOptionsSource,
  locale: string,
): { label: string; value: string }[] =>
  getGenderOptions(getProfileOptions(source).genders, locale)
