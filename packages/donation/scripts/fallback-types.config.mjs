// What the donation module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: its two collections, the corner of the site's auth
// collection it reads: a donor's name, email, address and processor
// customer, the public id a code and a checkout carry. A location and a
// legal entity are the location module's, an optional peer, so they are the
// few fields read of one, written here.

const config = {
  order: ['User', 'Donation', 'RecurringDonation'],
  related: 'User|Location|LegalEntity|Donation|RecurringDonation',
  pick: {
    User: ['name', 'email', 'publicId', 'stripeCustomerId'],
  },
  header: `/*
 * The donation module's documents where the site has generated no types:
 * the fallbacks \`ResolveDocument\` (\`./types.ts\`) stands in with. They are the module's own
 * shape (what \`pnpm generate:types\` writes for the dev config), with ids
 * widened to \`number | string\`, since a site chooses its id type, the auth
 * collection reduced to what the module reads of it, and a location and a
 * legal entity the few fields read of one. A field the module's own code
 * reads that is missing here fails \`check:types:untyped\`, so this file is
 * kept to what is read; a field nothing reads may stay. Derived by
 * \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
/** A location of the location module, an optional peer, as far as this module reads one. */
export interface Location {
  id: number | string
  legalEntity?: (number | string | null) | LegalEntity
  main?: boolean | null
  name: string
  slug?: string | null
  timezone?: string | null
}

/** A legal entity of the location module, as far as a receipt and a letter read one. */
export interface LegalEntity {
  id: number | string
  acknowledgment?: string | null
  legalName: string
  mailingAddress?: {
    country?: string | null
    extendedAddress?: string | null
    locality?: string | null
    postalCode?: string | null
    region?: string | null
    streetAddress?: string | null
  }
  religiousBenefitsOnly?: boolean | null
  signatoryName?: string | null
  signatoryTitle?: string | null
  signature?: string | null
  taxId?: string | null
  taxStatement?: string | null
  taxStatus?: ('us-501c3' | 'other') | null
}

`,
}

export default config
