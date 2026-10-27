// What the publication module reads of its dev config's generated types,
// for `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts`
// from: its own four collections and a biography's
// name; the upload collection is the content module's type, since the
// cover is drawn by its `Media` section, and an editor's account an id.

const config = {
  order: [
    'Biography',
    'Publication',
    'PublicationEntry',
    'Series',
    'PublicationFile',
  ],
  related:
    'Media|Biography|Publication|PublicationEntry|Series|PublicationFile|User',
  pick: {
    Biography: ['name', 'slug'],
  },
  header: `/*
 * The publication module's documents where the site has generated no
 * types: the fallbacks \`ResolveDocument\` (\`./types.ts\`) stands
 * in with. They are the module's
 * own shape (what \`pnpm generate:types\` writes for the dev config), with
 * ids widened to \`number | string\`, since a site chooses its id type, the
 * site's biographies reduced to what the module reads of them, its upload
 * collection the content module's type, and the auth collection an id
 * alone. A field the module's
 * own code reads that is missing here fails \`check:types:untyped\`, so
 * this file is kept to what is read; a field nothing reads may stay.
 * Derived by \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import type { Media } from '@pravahaone/payload-content/types'
import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

`,
  // The site's auth collection: the module reads nothing of it beyond an
  // id, whether a relationship or an authorship stamp points at it. The
  // upload collection: the content module's type, site's or fallback.
  finish: (body) =>
    body
      .replace(
        /\bnumber \| string \| User\b/g,
        'number | string | UntypedDocument',
      )
      .replace(/\bMediaUntyped\b/g, 'Media'),
}

export default config
