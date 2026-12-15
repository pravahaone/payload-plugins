import type { ContentTranslationKeys } from '../translations'
import type { RecordKind } from './options'

/**
 * A kind of the plugin's own, whose label is a key, so a mistyped one fails
 * the type check.
 */
type OwnKind = Omit<RecordKind, 'label'> & { label: ContentTranslationKeys }

/** The kinds of place the panel offers by default. */
export const PLACE_KINDS: readonly RecordKind[] = [
  { icon: 'building', label: 'content:kinds.building', value: 'building' },
  { icon: 'school', label: 'content:kinds.campus', value: 'campus' },
  { icon: 'trees', label: 'content:kinds.town', value: 'town' },
  { icon: 'building-2', label: 'content:kinds.city', value: 'city' },
] satisfies readonly OwnKind[]

/** The kinds of facility the panel offers by default. */
export const FACILITY_KINDS: readonly RecordKind[] = [
  { icon: 'theater', label: 'content:kinds.hall', value: 'hall' },
  { icon: 'building', label: 'content:kinds.building', value: 'building' },
  { icon: 'door-open', label: 'content:kinds.room', value: 'room' },
  { icon: 'store', label: 'content:kinds.shop', value: 'shop' },
] satisfies readonly OwnKind[]

/** Returns a stored kind's icon; null for a value no longer offered. */
export const findKindIcon = (
  kinds: readonly RecordKind[],
  value: null | string | undefined,
): null | string => kinds.find((kind) => kind.value === value)?.icon ?? null
