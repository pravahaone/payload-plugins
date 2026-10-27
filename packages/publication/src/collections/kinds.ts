import type { PublicationTranslationKeys } from '../translations'

/**
 * A kind of publication: what a publication is called, and what the `epub`
 * option is keyed by. One per publication; the plugin ships one, and a site
 * names its own.
 */
export type PublicationKind = {
  /** The panel's label: a key in the `publication` namespace, or a plain string for a site's own kind. */
  label: PublicationTranslationKeys | (string & {})
  /** What is stored; letters, digits and hyphens. */
  value: string
}

/** The kinds the panel offers where the site names none. */
export const PUBLICATION_KINDS: readonly PublicationKind[] = [
  { label: 'publication:kinds.periodical', value: 'periodical' },
] satisfies readonly (Omit<PublicationKind, 'label'> & {
  label: PublicationTranslationKeys
})[]

/** The kind a stored value names, or undefined for one no longer offered. */
export const publicationKindOf = (
  kinds: readonly PublicationKind[],
  value: null | string | undefined,
): PublicationKind | undefined => kinds.find((kind) => kind.value === value)
