/**
 * The `pronouns` codes. There is no `other` entry: a pronoun set outside the
 * list is left unselected, not forced into free text.
 */
type PronounCode = 'he-him' | 'she-her' | 'they-them'

/**
 * The `pronouns` options, each a code and its English label, for the admin
 * panel's select and an app's own profile form.
 */
export const PRONOUN_OPTIONS: { label: string; value: PronounCode }[] = [
  { label: 'he/him', value: 'he-him' },
  { label: 'she/her', value: 'she-her' },
  { label: 'they/them', value: 'they-them' },
]
