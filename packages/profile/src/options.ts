import type { CaptchaOptions } from 'better-auth/plugins'
import { isSupportedCountry, type CountryCode } from 'libphonenumber-js'
import * as z from 'zod'

import type { PayloadRequest, Where } from 'payload'

import type { AddressComponent } from '@pravahaone/payload-fields/address'
import {
  checkedGenders,
  gendersIn,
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

import { checkedTiers, type Tier } from './lib/tiers'

/** A title: a lowercase code (`hon`), its English label, and `staffOnly` for staff to set. */
export type Honorific = { label: string; staffOnly?: boolean; value: string }

/** How members' age is collected and acted on: legal thresholds, kept in the site's source. */
export type MemberPolicy = {
  /** The age of full legal capacity: below it an account is restricted (marketing consent cannot stand) and a guest counts as a child. */
  ageOfMajority: number
  /** Whether the profile asks for a birthdate at all. Requires field-encryption keys. */
  collectBirthdate: boolean
  /** The youngest age the site accepts a member at: stated at sign-up, and a birthdate under it is refused. 13 suits a site that serves only the United States. */
  minimumAge: number
  /** Whether a birthdate under the threshold restricts the account, or is only stored. */
  restrictMinorAccounts: boolean
}

/** The member policy where the site says nothing. */
export const memberPolicyDefaults: MemberPolicy = {
  ageOfMajority: 18,
  collectBirthdate: false,
  minimumAge: 16,
  restrictMinorAccounts: true,
}

/** A permission the site gives, answered at once from the request, so it also serves as a Payload `Access`. */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who may read and change people's accounts: required; a member keeps their own record whatever it says. */
export type ProfileAccess = {
  /** Changes what proves who a person is and how they sign in; reads sign-in records. */
  manageCredentials: Permission
  /** Corrects another person's record: name, addresses, phones, not what proves who they are. */
  updateUsers: Permission
  /** Erases a person's account for good. */
  eraseUsers: Permission
  /** Writes notes and documents about people, reads them, and resends a verification. */
  writeUserRecords: Permission
  /** Deletes a note or a document, changes a colleague's note, clears out merge requests. */
  manageUserRecords: Permission
  /** Memorializes the account of someone who has died. */
  memorializeUsers: Permission
  /** Starts, carries out and cancels a merge of two accounts that are one person. */
  mergeUsers: Permission
  /** Reads a person's whole record. */
  readUsers: Permission
  /** Moves one person's records to another account. */
  reassignUserRecords: Permission
}

/** Nobody does the staff work: where the plugin has not run. */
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
 * What the plugin is told, once, by whoever installs it; it reads no
 * environment variable, and every default is inert.
 */
export type ProfileOptions = {
  /** Who does the staff work on people's accounts. */
  access: ProfileAccess
  /**
   * Whether the plugin is off. Its collections, fields and job tasks stay,
   * so the schema stays the same, and so does the erasure of closed
   * accounts and expired data. Nobody can sign in: Better Auth is not
   * mounted, and Payload's password sign-in stays off. No other endpoint,
   * start-up step, panel view or mail on a write.
   * @default false
   */
  disabled?: boolean
  /** Where a member's picture comes from beside a linked photo. */
  avatars?: {
    /** Show the member's Gravatar where they have no photo; it sends a hash of their address and the viewer's IP address to Gravatar. Where the site sets no `admin.avatar`, it also decides the panel's account picture. Off unless said. */
    gravatar?: boolean
  }
  /** Better Auth's public URL. */
  auth?: {
    /** Origin of auth links; absent, links are relative, never `site.url`. */
    baseUrl?: string
    /** Better Auth's secret; absent, Better Auth reads `BETTER_AUTH_SECRET` itself. A placeholder stops a production run. */
    secret?: string
    /** The site's other origins (a preview's branch address), accepted too. */
    trustedOrigins?: readonly string[]
    /** Better Auth's error messages by Payload language code (error code to message), merged over its own dictionaries. */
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
    /** Where Better Auth reads the visitor's address for its rate limits and sessions (its `advanced.ipAddress`): the headers, and the proxies whose addresses a forwarded header may end with. Absent or empty, Better Auth's default: one address in `x-forwarded-for`. */
    ipAddress?: {
      ipAddressHeaders?: readonly string[]
      trustedProxies?: readonly string[]
    }
  }
  /**
   * Overrides for the collections the plugin owns: any setting but the slug,
   * the fields as a function of the plugin's. `users` is the site's own.
   */
  overrides?: {
    pendingEmailLinks?: CollectionOverride
    userDocuments?: CollectionOverride
    userJournal?: CollectionOverride
    userMergeRequests?: CollectionOverride
    userNotes?: CollectionOverride
  }
  /** Where local storage keeps documents staff upload for members (`user-documents` by default); a storage adapter takes over. */
  documents?: { staticDir?: string }
  /**
   * Better Auth's captcha, the provider the app's. `endpoints` defaults to
   * sign-up alone, as the panel's login sends no token; `/which-address` is
   * held whatever it lists. Absent, neither has a captcha.
   */
  captcha?: CaptchaOptions
  /**
   * Keys for Payload's `encrypt` on what members write about themselves, the
   * first writing and every one reading; absent, nothing is encrypted.
   */
  crypto?: { encryptionKeys?: readonly string[] }
  /**
   * The genders a member may give on their profile, the built-in four
   * (`GENDER_OPTIONS`) where not said. Pass the reservation plugin the same
   * list, so a booking offers what the profile does.
   */
  genders?: readonly GenderOption[]
  /**
   * The titles a person may be addressed by, in place of the built-in ones
   * (spread `HONORIFIC_PREFIX_OPTIONS` in to keep them). An empty list or a
   * repeated code is refused at boot; a `staffOnly` one is set by staff.
   * @default HONORIFIC_PREFIX_OPTIONS
   */
  honorifics?: readonly Honorific[]
  /**
   * The suffixes a name may end with, in place of Jr, Sr and PhD; checked
   * at boot as `honorifics` are.
   * @default HONORIFIC_SUFFIX_OPTIONS
   */
  honorificSuffixes?: readonly HonorificOption[]
  /** How members' age is collected and acted on; `memberPolicyDefaults` where not said. */
  memberPolicy?: Partial<MemberPolicy>
  /**
   * The site's records a person holds by their address, as seo names the
   * collections it adds to: an address an account verifies links the rows
   * at it that no account holds yet. None unless said.
   */
  records?: readonly RecordsByAddress[]
  /**
   * The standings a person may hold (member, volunteer, coordinator), set by
   * staff who edit people, each with an optional `parent` it implies. With
   * none, the users collection has no tiers field.
   */
  tiers?: readonly Tier[]
  /** What a member is told each record is, by `collection.field`: a plural message key of the site's. Profile labels its own. */
  recordLabels?: Readonly<Record<string, string>>
  /** Rows kept about a person, not theirs to lose, by `collection.field`: moved on a merge, never counted as held. Profile's own are among them. */
  incidentalRecords?: readonly string[]
  /** What happens to a closed account: how long it can be restored, and its erasure after that. */
  recovery?: {
    /** Erase a closed account once its window ends, by a daily task; on unless said. */
    eraseAfterWindow?: boolean
    /** How many days before the erasure the account is mailed a warning; 7 unless said, 0 for none. */
    warningDays?: number
    /** How long a closed account, and the address it gave up, can be restored, in days; 30 unless said. */
    windowDays?: number
  }
  /** What sign-up asks for and where it lands. */
  signup?: {
    /**
     * Where a signed-in member with nowhere more specific to go lands, without
     * a locale (`/account`); the locale home page unless said.
     */
    defaultPostLoginPath?: string
    /** The zone a new account gets when none was captured; none unless said. */
    defaultTimezone?: string
    /** Whether sign-up demands a first name; off unless said. */
    requireFirstName?: boolean
  }
  /**
   * Google's place search and Address Validation on a member's addresses,
   * with the site's browser key; without a key, neither shows. `search` and
   * `check` put the site's own admin component in place of Google's search
   * above each address or its check below it, each on its own.
   */
  address?: {
    /** The site's own check below each address, which records a verdict. */
    check?: AddressComponent
    google?: { apiKey?: string; uspsCass?: boolean }
    /** The site's own search above each address, which fills its parts. */
    search?: AddressComponent
  }
  /** The site's own facts the account screens need. */
  site?: {
    /** The country a phone number is read in when it names none, as an ISO code; `US` unless said or where the phone library knows no such country. */
    defaultCountry?: string
  }
  /** Two-step verification, the same for every account. */
  twoFactor?: {
    /**
     * `voluntary`: a person turns two-step verification on if they wish.
     * `mandatory`: every account has it on from the moment it is created
     * (an existing one at its next password sign-in), with the emailed
     * code where it has set up nothing better, and nobody can turn it off.
     * `voluntary` unless said.
     */
    mode?: 'mandatory' | 'voluntary'
    /**
     * Whether an account with a passkey or an authenticator app is still
     * offered an emailed or texted code, and opened by an emailed link. The
     * mailbox alone then opens any account again. Off unless said.
     */
    emailAndTextFallback?: boolean
  }
  /** Text messages the plugin sends: phone verification and texted codes. */
  sms?: {
    /**
     * The countries, as ISO codes, whose numbers the site texts; a number
     * elsewhere is not texted. `[site.defaultCountry]` unless said. Set the
     * same list at the SMS provider.
     */
    countries?: readonly string[]
  }
  /** Social sign-in providers; a provider with both values is offered. */
  social?: {
    apple?: { clientId: string; clientSecret: string }
    google?: { clientId: string; clientSecret: string }
  }
}

/**
 * A collection of the site's whose rows a person holds by their address: the field the address is in, a dotted path where
 * it is in a group, and the relationship to the accounts that links a row
 * to one. `where` narrows the rows an address claims. A collection the
 * site does not have is passed over, so one list serves every site.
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
  avatars: { gravatar: boolean }
  address: {
    check?: AddressComponent
    google: { apiKey?: string; uspsCass: boolean }
    search?: AddressComponent
  }
  auth: {
    baseUrl: string | undefined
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
  site: { defaultCountry: CountryCode }
  sms: { countries: readonly CountryCode[] }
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
const checkedHonorifics = <Option extends HonorificOption>(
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
const checkedIpAddress = ({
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
const checkedMemberPolicy = (policy: MemberPolicy): MemberPolicy => {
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
const checkedSmsCountries = (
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

/** The options as the plugin uses them: each with its default. */
export const resolveProfileOptions = (
  options: Omit<ProfileOptions, 'access'> & { access?: ProfileAccess } = {},
): ResolvedProfileOptions => ({
  // Only `DEFAULTS` is resolved without it; the app always passes `access`.
  access: options.access ?? NOBODY,
  disabled: options.disabled ?? false,
  avatars: { gravatar: options.avatars?.gravatar ?? false },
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
    secret: options.auth?.secret?.trim() || undefined,
    translations: options.auth?.translations ?? {},
    trustedOrigins: options.auth?.trustedOrigins ?? [],
    breachedPasswords: options.auth?.breachedPasswords ?? false,
    ipAddress: checkedIpAddress(options.auth?.ipAddress),
  },
  captcha: options.captcha,
  overrides: options.overrides ?? {},
  crypto: { encryptionKeys: options.crypto?.encryptionKeys ?? [] },
  genders: checkedGenders(options.genders),
  honorifics: checkedHonorifics<Honorific>(
    'honorifics',
    options.honorifics ?? HONORIFIC_PREFIX_OPTIONS,
  ),
  honorificSuffixes: checkedHonorifics<HonorificOption>(
    'honorificSuffixes',
    options.honorificSuffixes ?? HONORIFIC_SUFFIX_OPTIONS,
  ),
  memberPolicy: checkedMemberPolicy({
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
  site: {
    defaultCountry: supportedCountry(options.site?.defaultCountry),
  },
  sms: {
    countries: checkedSmsCountries(
      options.sms?.countries,
      supportedCountry(options.site?.defaultCountry),
    ),
  },
  social: {
    ...(options.social?.google ? { google: options.social.google } : {}),
    ...(options.social?.apple ? { apple: options.social.apple } : {}),
  },
  tiers: checkedTiers(options.tiers),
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
export const profileOptions = profileOptionsStore.read

/** Returns the titles the app offers: its own, or the built-in ones. */
export const honorificPrefixOptionsOf = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => profileOptions(source).honorifics

/** Returns the suffixes the app offers: its own, or the built-in ones. */
export const honorificSuffixOptionsOf = (
  source: ProfileOptionsSource,
): readonly HonorificOption[] => profileOptions(source).honorificSuffixes

/**
 * Returns the genders a member may give, labeled in `locale`, for the account
 * page.
 */
export const gendersOf = (
  source: ProfileOptionsSource,
  locale: string,
): { label: string; value: string }[] =>
  gendersIn(profileOptions(source).genders, locale)
