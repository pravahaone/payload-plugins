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
  rules: { 'restricted-syntax': restrictedSyntax },
}
