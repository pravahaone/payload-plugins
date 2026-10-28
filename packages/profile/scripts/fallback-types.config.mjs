// What the profile module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: the auth collection whole (this is the module
// that owns it, so every field it puts there is carried), and its own five
// collections. Nothing here relates to an upload.

const config = {
  order: [
    'User',
    'PendingEmailLink',
    'UserDocument',
    'UserJournal',
    'UserMergeRequest',
    'UserNote',
  ],
  related:
    'User|PendingEmailLink|UserDocument|UserJournal|UserMergeRequest|UserNote',
  header: `/*
 * The profile module's documents where the site has generated no types: the
 * fallback \`ResolveDocument\` (\`./types.ts\`) stands in with. They are the module's own
 * shape (what \`pnpm generate:types\` writes for the dev config), with ids
 * widened to \`number | string\`, since a site chooses its id type, the
 * timezone and country literals collapsed to the plugin's own types. The
 * auth collection is carried whole: this module owns it, and the modules
 * that read a corner of it type that corner themselves. A field the
 * module's own code reads that is missing here fails
 * \`check:types:untyped\`. Derived by
 * \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { CountryCode } from '@pravahaone/payload-fields/address'

`,
  // The timezone is any IANA zone and an address's country the platform's
  // list of codes, not the six hundred and two hundred and fifty literals
  // the generated file spells out.
  transform: (name, text) =>
    name === 'User'
      ? text
          .replace(
            /timezone\?:\s*\|\s*\(\s*(?:\|\s*'[A-Za-z_+\-/0-9]+'\s*)+\)\s*\|\s*null;/,
            'timezone?: string | null;',
          )
          .replace(
            /country\?:\s*\|\s*\(\s*(?:\|\s*'[A-Z]{2}'\s*)+\)\s*\|\s*null;/g,
            'country?: CountryCode | null;',
          )
      : text,
}

export default config
