import type { Field } from 'payload'

import { cleanText } from './clean-text'
import type { FieldsTranslationKeys } from './translations'
import { translateLabel } from './translations/labels'

type HonorificPrefixCode = 'mr' | 'mrs' | 'ms' | 'dr' | 'rev' | 'prof'

/** A title or suffix as a select offers it: its code and English label. */
export type HonorificOption = { label: string; value: string }

type HonorificSuffixCode = 'jr' | 'sr' | 'phd'

/**
 * The built-in titles, offered where the app gives none of its own; spread
 * them into the app's list to keep them. Codes with English labels, since a
 * composed name is one value for every locale.
 */
export const HONORIFIC_PREFIX_OPTIONS: {
  label: string
  value: HonorificPrefixCode
}[] = [
  { label: 'Mr', value: 'mr' },
  { label: 'Mrs', value: 'mrs' },
  { label: 'Ms', value: 'ms' },
  { label: 'Dr', value: 'dr' },
  { label: 'Rev', value: 'rev' },
  { label: 'Prof', value: 'prof' },
]

/**
 * The built-in suffixes, generational and academic, offered where the app
 * gives none of its own; spread them into the app's list to keep them.
 */
export const HONORIFIC_SUFFIX_OPTIONS: {
  label: string
  value: HonorificSuffixCode
}[] = [
  { label: 'Jr', value: 'jr' },
  { label: 'Sr', value: 'sr' },
  { label: 'PhD', value: 'phd' },
]

/** Returns a stored code's label; `''` for none, or for one not on the list. */
export const getHonorificLabel = (
  code: null | string | undefined,
  options: readonly { label: string; value: string }[],
): string => options.find((option) => option.value === code)?.label ?? ''

/** The name parts as a document carries them. */
export type NameParts = {
  additionalName?: null | string
  familyName?: null | string
  givenName?: null | string
  honorificPrefix?: null | string
  honorificSuffix?: null | string
}

/** Matches a name written in Chinese, Japanese or Korean script. */
const FAMILY_FIRST_SCRIPT =
  /^[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}\s]+$/u

/**
 * Returns the full name the parts make, the title and suffix by their
 * labels in `prefixes` and `suffixes`, in the order prefix, given,
 * additional, family, suffix. A name written in Chinese, Japanese or Korean
 * script puts the family name first, as those languages write it. A code
 * not on its list is left out. `''` with neither a given nor a family name,
 * since a title or a middle name alone names nobody.
 */
export const formatFullName = (
  parts: NameParts,
  prefixes: readonly HonorificOption[] = HONORIFIC_PREFIX_OPTIONS,
  suffixes: readonly HonorificOption[] = HONORIFIC_SUFFIX_OPTIONS,
): string => {
  const given = parts.givenName?.trim() ?? ''
  const family = parts.familyName?.trim() ?? ''
  if (!given && !family) return ''
  const additional = parts.additionalName?.trim() ?? ''
  const familyFirst = FAMILY_FIRST_SCRIPT.test(`${family}${given}${additional}`)
  return [
    getHonorificLabel(parts.honorificPrefix, prefixes),
    ...(familyFirst
      ? [family, given, additional]
      : [given, additional, family]),
    getHonorificLabel(parts.honorificSuffix, suffixes),
  ]
    .filter(Boolean)
    .join(' ')
}

/** The admin panel's key for each of the built-in titles and suffixes. */
const PANEL_KEYS: Record<
  HonorificPrefixCode | HonorificSuffixCode,
  FieldsTranslationKeys
> = {
  dr: 'payload-fields:titleDr',
  jr: 'payload-fields:suffixJr',
  mr: 'payload-fields:titleMr',
  mrs: 'payload-fields:titleMrs',
  ms: 'payload-fields:titleMs',
  phd: 'payload-fields:suffixPhd',
  prof: 'payload-fields:titleProf',
  rev: 'payload-fields:titleRev',
  sr: 'payload-fields:suffixSr',
}

/**
 * Returns a select's options: a built-in entry in the admin panel's language,
 * any other, a built-in code the app relabels included, as the app wrote it.
 */
const inPanel = (
  options: readonly HonorificOption[],
  builtIn: readonly HonorificOption[],
) =>
  options.map(({ label: text, value }) => ({
    label:
      Object.hasOwn(PANEL_KEYS, value) &&
      builtIn.some((option) => option.value === value && option.label === text)
        ? translateLabel(PANEL_KEYS[value as keyof typeof PANEL_KEYS])
        : text,
    value,
  }))

const cleaned = { beforeValidate: [cleanText] }

/** The longest name part stored. */
const NAME_PART_LENGTH = 100

/**
 * Returns a person's name as schema.org/Person's five parts, in two rows of
 * flat sibling fields that a sign-in library's extra fields can carry, none
 * required. A title or suffix outside the list offered is left unselected.
 */
export const nameFields = ({
  honorifics = HONORIFIC_PREFIX_OPTIONS,
  honorificSuffixes = HONORIFIC_SUFFIX_OPTIONS,
}: {
  /**
   * The titles offered, in place of the built-in ones.
   * @default HONORIFIC_PREFIX_OPTIONS
   */
  honorifics?: readonly HonorificOption[]
  /**
   * The suffixes offered, in place of the built-in ones.
   * @default HONORIFIC_SUFFIX_OPTIONS
   */
  honorificSuffixes?: readonly HonorificOption[]
} = {}): Field[] => [
  {
    type: 'row',
    fields: [
      // Not required: a social sign-up may supply only an email.
      {
        name: 'givenName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: translateLabel('payload-fields:givenName'),
        hooks: cleaned,
      },
      {
        name: 'familyName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: translateLabel('payload-fields:familyName'),
        hooks: cleaned,
      },
    ],
  },
  {
    type: 'row',
    fields: [
      // A checkout form's `title` maps onto it.
      {
        name: 'honorificPrefix',
        type: 'select',
        label: translateLabel('payload-fields:honorificPrefix'),
        options: inPanel(honorifics, HONORIFIC_PREFIX_OPTIONS),
      },
      // The middle name.
      {
        name: 'additionalName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: translateLabel('payload-fields:additionalName'),
        hooks: cleaned,
      },
      // Generational suffixes and credentials alike, as schema.org has it.
      {
        name: 'honorificSuffix',
        type: 'select',
        label: translateLabel('payload-fields:honorificSuffix'),
        options: inPanel(honorificSuffixes, HONORIFIC_SUFFIX_OPTIONS),
      },
    ],
  },
]
