// What the reservation module reads of its dev config's generated types,
// for `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts`
// from: its own three collections and the stays
// plugin's three, and the corner of the site's auth collection it reads:
// a member's name, email, language, address and processor customer, the
// public id a ticket carries. A location, the upload an event's image is
// and the legal document a waiver names are the location and content
// modules', optional peers, so each is the few fields read of one, written
// here.

const config = {
  order: [
    'User',
    'StayRoom',
    'StayType',
    'Reservation',
    'Event',
    'Registration',
    'WaiverSnapshot',
  ],
  related:
    'User|Location|LegalDocument|Media|PaymentReport|StayRoom|StayType|Reservation|Event|Registration|WaiverSnapshot',
  pick: {
    User: [
      'name',
      'givenName',
      'familyName',
      'email',
      'preferredLocale',
      'publicId',
      'addresses',
      'phones',
      'stripeCustomerId',
    ],
  },
  header: `/*
 * The reservation module's documents where the site has generated no
 * types: the fallbacks \`ResolveDocument\` (\`./types.ts\`) stands
 * in with. They are the
 * module's own shape (what \`pnpm generate:types\` writes for the dev
 * config), with ids widened to \`number | string\`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, the
 * payment module's documents its own types, and a location, an upload and a
 * legal document the few fields read of one. A
 * field the module's own code reads that is missing here fails
 * \`check:types:untyped\`, so this file is kept to what is read; a field
 * nothing reads may stay.
 * Derived by \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import type { PaymentReport } from '@pravahaone/payload-payment/types'

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

/** A legal document of the content module, an optional peer, as far as a waiver reads one. */
export interface LegalDocument {
  id: number | string
  body: RichText
  slug: string
  title: string
  version: string
}

/** An upload of the site's, as Payload keeps one and this module reads it. */
export interface Media {
  id: number | string
  alt?: string | null
  url?: string | null
  updatedAt: string
  createdAt: string
}

/** A location of the location module, an optional peer, as far as this module reads one. */
export interface Location {
  id: number | string
  name: string
  slug?: string | null
  timezone?: string | null
}

`,
  // An address's country is a code, not the two hundred and fifty literals
  // the generated file spells out; the module never reads it.
  transform: (name, text) =>
    name === 'User'
      ? text.replace(
          /country\?:\s*\|\s*\(\s*(?:\|\s*'[A-Z]{2}'\s*)+\)\s*\|\s*null;/,
          'country?: string | null;',
        )
      : text,
}

export default config
