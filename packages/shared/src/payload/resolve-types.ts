import type { GeneratedTypes } from 'payload'

/**
 * A plugin's document type for a collection: the app's generated type
 * where its `GeneratedTypes` has one, else the plugin's fallback, so a
 * package type-checks either way.
 */
export type ResolveDocument<
  Slug extends string,
  Fallback,
> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

/** A plugin's global type, resolved the same way. */
export type ResolveGlobal<
  Slug extends string,
  Fallback,
> = GeneratedTypes extends {
  globals: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback
