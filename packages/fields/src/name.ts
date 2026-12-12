import type { Field } from 'payload'

import { cleanText } from './clean-text'
import type { FieldsTranslationKeys } from './translations'
import { tr } from './translations/labels'

/*
 * A person's name as schema.org/Person's five parts, flat sibling fields
 * a sign-in library's extra fields can carry, none required. The titles are
 * curated codes with English labels, as a composed name is one value for
 * every locale, and no `other`: a title outside the list is left
 * unselected; a site declares titles of its own.
 */

type HonorificPrefixCode = 'mr' | 'mrs' | 'ms' | 'dr' | 'rev' | 'prof'

/** A title as a select offers it: the stored code and its English label. */
export type HonorificOption = { label: string; value: string }

type HonorificSuffixCode = 'jr' | 'sr' | 'phd'

/** The built-in titles, which every site offers. */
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

/** The titles a site offers: the built-in ones, then those it declared. */
export const honorificPrefixOptions = (
  declared: readonly HonorificOption[] = [],
): HonorificOption[] => [...HONORIFIC_PREFIX_OPTIONS, ...declared]

/** The built-in suffixes, generational and academic. */
export const HONORIFIC_SUFFIX_OPTIONS: {
  label: string
  value: HonorificSuffixCode
}[] = [
  { label: 'Jr', value: 'jr' },
  { label: 'Sr', value: 'sr' },
  { label: 'PhD', value: 'phd' },
]

/** Returns a stored code's label; `''` for none, or for one not on the list. */
export const honorificLabel = (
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

/**
 * The full name the parts make, titles by their labels in a fixed order
 * (prefix, given, additional, family, suffix); `''` with neither a given
 * nor a family name, since a title or a middle name alone names nobody.
 */
export const composeName = (
  parts: NameParts,
  prefixes: readonly HonorificOption[] = HONORIFIC_PREFIX_OPTIONS,
): string => {
  const given = parts.givenName?.trim() ?? ''
  const family = parts.familyName?.trim() ?? ''
  if (!given && !family) return ''
  return [
    honorificLabel(parts.honorificPrefix, prefixes),
    given,
    parts.additionalName?.trim() ?? '',
    family,
    honorificLabel(parts.honorificSuffix, HONORIFIC_SUFFIX_OPTIONS),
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

/** A select's options in the panel's language; a site's own titles as it wrote them. */
const inPanel = (options: readonly HonorificOption[]) =>
  options.map(({ label: text, value }) => ({
    label: Object.hasOwn(PANEL_KEYS, value)
      ? tr(PANEL_KEYS[value as keyof typeof PANEL_KEYS])
      : text,
    value,
  }))

const cleaned = { beforeValidate: [cleanText] }

/** The longest name part stored. */
const NAME_PART_LENGTH = 100

/**
 * The five parts in two rows, the titles offering the built-in ones and then
 * `honorifics`, those the site declared.
 */
export const nameFields = ({
  honorifics = [],
}: { honorifics?: readonly HonorificOption[] } = {}): Field[] => [
  {
    type: 'row',
    fields: [
      // Not required: a social sign-up may supply only an email.
      {
        name: 'givenName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: tr('payload-fields:givenName'),
        hooks: cleaned,
      },
      {
        name: 'familyName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: tr('payload-fields:familyName'),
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
        label: tr('payload-fields:honorificPrefix'),
        options: inPanel(honorificPrefixOptions(honorifics)),
      },
      // The middle name.
      {
        name: 'additionalName',
        type: 'text',
        maxLength: NAME_PART_LENGTH,
        label: tr('payload-fields:additionalName'),
        hooks: cleaned,
      },
      // Generational suffixes and credentials alike, as schema.org has it.
      {
        name: 'honorificSuffix',
        type: 'select',
        label: tr('payload-fields:honorificSuffix'),
        options: inPanel(HONORIFIC_SUFFIX_OPTIONS),
      },
    ],
  },
]
