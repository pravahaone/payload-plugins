import type { SelectField } from 'payload'

/**
 * A gender the app offers: a lowercase code and its label, in Payload's
 * shape, one string or one per language.
 */
export type GenderOption = {
  label: Record<string, string> | string
  value: string
}

/** The genders offered where the app sets none. */
export const GENDER_OPTIONS: readonly GenderOption[] = [
  { label: { en: 'Female', es: 'Femenino' }, value: 'female' },
  { label: { en: 'Male', es: 'Masculino' }, value: 'male' },
  { label: { en: 'Other', es: 'Otro' }, value: 'other' },
  {
    label: { en: 'Prefer not to say', es: 'Prefiero no decirlo' },
    value: 'prefer-not-to-say',
  },
]

/**
 * Returns the app's list, `GENDER_OPTIONS` where it sets none; throws at
 * start-up on an empty list, a code that is not a lowercase code or is given
 * twice, and an empty label.
 */
export const requireValidGenders = (
  genders: readonly GenderOption[] = GENDER_OPTIONS,
): readonly GenderOption[] => {
  if (genders.length === 0) {
    throw new Error('genders: give at least one, or leave the option out')
  }
  const taken = new Set<string>()
  for (const { label, value } of genders) {
    const labels = typeof label === 'string' ? [label] : Object.values(label)
    if (
      !/^[a-z][a-z0-9-]*$/.test(value) ||
      labels.length === 0 ||
      labels.some((text) => !text?.trim())
    ) {
      throw new Error(
        `genders: "${value}" needs a lowercase code such as female and a label`,
      )
    }
    if (taken.has(value)) {
      throw new Error(`genders: "${value}" is given twice`)
    }
    taken.add(value)
  }
  return genders
}

/** Returns an option's label in `language`, else in English, else its first. */
export const getGenderLabel = (
  option: GenderOption,
  language: string,
): string =>
  typeof option.label === 'string'
    ? option.label
    : (option.label[language] ??
      option.label.en ??
      Object.values(option.label)[0] ??
      option.value)

/**
 * Returns the optional `gender` select over the app's genders, so that
 * every form that asks offers the same choices.
 */
export const genderField = (
  genders: readonly GenderOption[],
  overrides: Partial<SelectField> = {},
): SelectField =>
  ({
    name: 'gender',
    type: 'select',
    options: genders.map(({ label, value }) => ({ label, value })),
    ...overrides,
  }) as SelectField

/**
 * Returns the genders as a form offers them in `language`: each code and its
 * label.
 */
export const getGenderOptions = (
  genders: readonly GenderOption[],
  language: string,
): { label: string; value: string }[] =>
  genders.map((option) => ({
    label: getGenderLabel(option, language),
    value: option.value,
  }))
