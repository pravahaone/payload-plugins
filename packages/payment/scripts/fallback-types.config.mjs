// What the payment module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: its three collections, and the corner
// of the site's auth collection it reads: the processor's customer, the
// name and email a payer is matched by, the public id a customer is
// created under.

const config = {
  order: ['User', 'IncomingPayment', 'PayerPairing', 'PaymentReport'],
  related: 'User|IncomingPayment|PayerPairing|PaymentReport',
  pick: {
    User: ['name', 'email', 'publicId', 'stripeCustomerId'],
  },
  header: `/*
 * The payment module's documents where the site has generated no types:
 * the fallbacks \`ResolveDocument\` (\`./types.ts\`)
 * stands in with. They are the
 * module's own shape (what \`pnpm generate:types\` writes for the dev
 * config), with ids widened to \`number | string\`, since a site chooses its
 * id type, and the auth collection reduced to what the module reads of
 * it. A field the module's own code reads that is missing here fails
 * \`check:types:untyped\`, so this file is kept to what is read; a field
 * nothing reads may stay. Derived by \`tools/scripts/fallback-types.mjs\` from
 * \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
`,
}

export default config
