// What the subscription module reads of its dev config's generated types,
// for `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts`
// from: its own three collections, the tag it
// extends, and the corner of the site's auth collection it reads: the
// address, the name and language, whether the address is verified, and the
// lifecycle stamps the profile module and Payload's trash add where the
// site has them.

const config = {
  order: ['Tag', 'User', 'Issue', 'Subscriber', 'Suppression'],
  related: 'Tag|User|Post',
  pick: {
    User: [
      'email',
      'name',
      'preferredLocale',
      'memorializedAt',
      'minorRestrictedAt',
      'emailVerified',
      'deletedAt',
    ],
  },
  header: `/*
 * The subscription module's documents where the site has generated no
 * types: the fallbacks \`ResolveDocument\` (\`./types.ts\`) stands
 * in with. They are the module's
 * own shape (what \`pnpm generate:types\` writes for the dev config), with
 * ids widened to \`number | string\`, since a site chooses its id type, the
 * listed collections' documents untyped, since a site lists its own, and
 * the auth collection reduced to what the module reads of it. A field the
 * module's own code reads that is missing here fails
 * \`check:types:untyped\`, so this file is kept to what is read; a field
 * nothing reads may stay. Derived by \`tools/scripts/fallback-types.mjs\`
 * from \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site listed, untyped. */
type UntypedDocument = JsonObject & TypeWithID

`,
  // A listed collection is whatever the site listed: its documents are
  // untyped here, and the relation names no slug.
  transform: (name, text) =>
    name === 'Issue'
      ? text.replace(
          /relationTo: 'posts';\n(\s*)value: string \| Post;/g,
          'relationTo: string;\n$1value: number | string | UntypedDocument;',
        )
      : text,
}

export default config
