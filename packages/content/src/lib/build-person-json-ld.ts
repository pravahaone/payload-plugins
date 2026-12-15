/** What a biography gives the structured data: its public record only. */
type PersonSubject = {
  /** The date of birth as stored, ISO. */
  born?: null | string
  /** The date of death as stored, ISO. */
  died?: null | string
  /** The portrait's absolute URL, when there is one. */
  image?: null | string
  name: string
  /** One line of role or affiliation. */
  role?: null | string
  /** The absolute URL of the person's page, where the record links to one. */
  url?: null | string
}

/**
 * Builds schema.org `Person` data from a biography, for the page about the
 * person, never from an account. Each optional member is added only where
 * the record has a value, so a record with a name alone gives a minimal,
 * valid `Person`. Takes plain fields, so the caller chooses what leaves the
 * record.
 */
export const buildPersonJsonLd = ({
  born,
  died,
  image,
  name,
  role,
  url,
}: PersonSubject): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'Person',
  name,
  ...(role ? { jobTitle: role } : {}),
  ...(image ? { image } : {}),
  ...(url ? { url } : {}),
  ...(born ? { birthDate: born.slice(0, 10) } : {}),
  ...(died ? { deathDate: died.slice(0, 10) } : {}),
})
