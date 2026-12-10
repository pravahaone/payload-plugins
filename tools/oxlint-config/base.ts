import { createRequire } from 'node:module'
import type { OxlintConfig } from 'oxlint'

/**
 * A Base UI part is reached through its primitive in
 * `@pravahaone/ui/components/ui`; Radix never. A
 * `no-restricted-imports` pattern each config lists with its own, since a
 * later override's options replace an earlier one's.
 */
export const primitiveParts = {
  group: ['@base-ui/react', '@base-ui/react/*', '@radix-ui/*'],
  message:
    'A Base UI part is reached through its primitive in @pravahaone/ui/components/ui; a part the primitive does not expose is imported with a comment saying which.',
}

/**
 * A presented secret is compared by `safeEqual`, the one caller of
 * `timingSafeEqual`: `paths` entries listed as `primitiveParts` is.
 */
export const secretCompares = ['node:crypto', 'crypto'].map((name) => ({
  importNames: ['timingSafeEqual'],
  message:
    'Compare a presented secret with safeEqual from @pravahaone/core/tokens or @pravahaone/shared/payload, the one caller of timingSafeEqual.',
  name,
}))

/**
 * A Local API call on `payload` or `req.payload` says whether it is held to
 * the access rules: Payload's own default overrides them. A call whose
 * options are a variable or a spread is not read; its author answers there.
 */
export const localApiAccess = {
  message:
    "A Local API call names overrideAccess: false with the request's user for what that user may do, true where the server acts for itself.",
  selector:
    "CallExpression:matches([callee.object.name='payload'], [callee.object.property.name='payload'])[callee.property.name=/^(count|countGlobalVersions|countVersions|create|delete|duplicate|find|findByID|findDistinct|findGlobal|findGlobalVersionByID|findGlobalVersions|findOne|findVersionByID|findVersions|restoreGlobalVersion|restoreVersion|update|updateGlobal)$/] > ObjectExpression:first-child:not(:has(> Property[key.name='overrideAccess'])):not(:has(> SpreadElement))",
}

const require = createRequire(import.meta.url)

/** The ESLint plugins oxlint lacks, as its JS plugins under their own names. */
export const plugin = {
  boundaries: {
    name: 'boundaries',
    specifier: require.resolve('eslint-plugin-boundaries'),
  },
  classes: {
    name: 'better-tailwindcss',
    specifier: require.resolve('eslint-plugin-better-tailwindcss'),
  },
  syntax: {
    name: 'pravaha',
    specifier: require.resolve('./restricted-syntax.mjs'),
  },
}

/** Rules shared by every workspace; only the rules named are on. */
export const base: OxlintConfig = {
  categories: { correctness: 'off' },
  ignorePatterns: [
    '**/node_modules/',
    '**/dist/',
    '**/.next/',
    '**/.turbo/',
    'oxlint.config.ts',
  ],
  options: { denyWarnings: true, reportUnusedDisableDirectives: 'warn' },
  rules: {
    // Logging goes through `payload.logger`, never the console.
    'no-console': 'warn',
  },
}
