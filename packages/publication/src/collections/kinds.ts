import type { PublicationTranslationKeys } from '../translations'

/**
 * A kind of publication: what a publication is called, and what the `epub`
 * option is keyed by. One per publication; the plugin ships one, and the
 * app may name its own in `kinds`.
 */
export type PublicationKind = {
  /**
   * The admin panel's label: a key in the `publication` namespace, or a plain
   * string for the app's own kind.
   */
  label: PublicationTranslationKeys | (string & {})
  /**
   * Whether entries are numbered from their place in the contents (`1`,
   * `1.1`, `1.2`) where they are shown: the contents, an entry's title and
   * the ePub. Nothing is stored.
   * @default false
   */
  numbered?: boolean
  /** What is stored; letters, digits and hyphens. */
  value: string
}

/** The plugin's kinds, offered where the app names none: `periodical`. */
export const PUBLICATION_KINDS: readonly PublicationKind[] = [
  { label: 'publication:kinds.periodical', value: 'periodical' },
] satisfies readonly (Omit<PublicationKind, 'label'> & {
  label: PublicationTranslationKeys
})[]

/**
 * Returns the kind a stored value names, or undefined for one no longer
 * offered.
 */
export const findPublicationKind = (
  kinds: readonly PublicationKind[],
  value: null | string | undefined,
): PublicationKind | undefined => kinds.find((kind) => kind.value === value)
