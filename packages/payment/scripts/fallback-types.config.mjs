// What the payment module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: its three collections and its global, and the corner
// of the site's auth collection it reads: the processor's customer, the
// name and email a payer is matched by, the public id a customer is
// created under.

const config = {
  order: [
    'User',
    'IncomingPayment',
    'PayerPairing',
    'PaymentReport',
    'PaymentInstruction',
  ],
  related:
    'User|IncomingPayment|PayerPairing|PaymentReport|PaymentInstruction|Media',
  pick: {
    User: ['name', 'email', 'publicId', 'stripeCustomerId'],
  },
  header: `/*
 * The payment module's documents where the site has generated no types:
 * the fallbacks \`ResolveDocument\`/\`ResolveGlobal\` (\`./types.ts\`)
 * stand in with. They are the
 * module's own shape (what \`pnpm generate:types\` writes for the dev
 * config), with ids widened to \`number | string\`, since a site chooses its
 * id type, the auth collection reduced to what the module reads of it, and
 * the upload collection an id alone. A field the module's own code reads
 * that is missing here fails \`check:types:untyped\`, so this file is kept
 * to what is read; a field nothing reads may stay. Derived by
 * \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

`,
  // The upload collection: the module reads nothing of a code's image but
  // its id and url, which every upload has.
  finish: (body) =>
    body.replace(
      /\(number \| string \| null\) \| Media\b/g,
      '(number | string | null) | UntypedDocument',
    ),
}

export default config
