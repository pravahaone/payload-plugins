// ESLint's `no-restricted-syntax` as an oxlint JS plugin, which oxlint has
// no native version of: each option's esquery `selector` is a visitor key,
// and a node it matches is reported with the option's `message`.
const restrictedSyntax = {
  meta: { schema: false },
  create: (context) =>
    Object.fromEntries(
      context.options.map(({ message, selector }) => [
        selector,
        (node) => context.report({ message, node }),
      ]),
    ),
}

export default {
  meta: { name: 'pravaha' },
  // One implementation under three names: each name keeps its own list of
  // selectors in every config layer, so one layer's list never replaces
  // another's.
  rules: {
    'link-roles': restrictedSyntax,
    'restricted-syntax': restrictedSyntax,
    'zone-reads': restrictedSyntax,
  },
}
