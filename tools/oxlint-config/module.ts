import type { OxlintConfig } from 'oxlint'

import { plugin, primitiveParts, secretCompares } from './base.ts'
import { next } from './next.ts'
import {
  DEV_MIGRATIONS,
  FIELD_SHAPE,
  SEARCHES,
  tierSettings,
  tiers,
  ZONE_READS,
} from './tiers.ts'

/** What a plugin may not import: it installs without the platform. */
const platformImports = {
  group: [
    '@pravahaone/core',
    '@pravahaone/core/*',
    '@pravahaone/theme',
    '@pravahaone/theme/*',
    '@pravahaone/ui',
    '@pravahaone/ui/*',
  ],
  message:
    'This plugin installs without the platform: take the fact as an option, or import it from @pravahaone/shared.',
}

/**
 * A plugin's build loads under plain Node, with no bundler, and `next` has no
 * `exports` map: a module of Next is imported by its file (`next/cache.js`),
 * as Payload's own build writes it. `next/navigation` is the exception,
 * which content's `redirects.tsx` imports where it is used.
 */
const bareNextImports = {
  message:
    'Name the file of a Next module (next/cache.js): next has no exports map, so plain Node does not find next/cache.',
  regex: '^next/[^.]+$',
}

/**
 * Configuration for a Pravaha module package (`packages/*`). The same rules
 * as the apps, since a module's views render inside them.
 *
 * Generated files are not linted: the dev config's `payload-types.ts` and
 * the fallback types derived from it are rewritten by their generators.
 * Scripts and tests write to the console by design.
 */
export const pravahaModule = ({
  onThePlatform = false,
}: {
  /** The platform itself: its `src` imports theme and ui, which a plugin may not; `check-payload-peers` refuses it on a plugin. */
  onThePlatform?: boolean
} = {}): OxlintConfig => {
  const config = next()
  return {
    ...config,
    ignorePatterns: [
      ...(config.ignorePatterns ?? []),
      'dev/payload-types.ts',
      'src/types.fallback.ts',
    ],
    settings: { ...config.settings, ...tierSettings },
    rules: {
      ...config.rules,
      // A module is App Router code; there is no `pages` directory for the
      // rule to find, and it says so on every run.
      'nextjs/no-html-link-for-pages': 'off',
    },
    overrides: [
      ...(config.overrides ?? []),
      ...tiers,
      {
        files: ['scripts/**', 'test/**', 'dev/**'],
        jsPlugins: [plugin.syntax],
        rules: {
          'no-console': 'off',
          'pravaha/restricted-syntax': [
            'error',
            DEV_MIGRATIONS,
            FIELD_SHAPE,
            ...SEARCHES,
          ],
        },
      },
      {
        // The browser's zone is read in one place, shared's `getBrowserZone()`.
        files: ['src/**/*.{ts,tsx}'],
        jsPlugins: [plugin.syntax],
        rules: { 'pravaha/zone-reads': ['error', ...ZONE_READS] },
      },
      {
        // A package names no database adapter: the site passes one. Its `dev/` configs and int tests boot one of their own.
        // The primitives' pattern is repeated here since this override
        // replaces `next()`'s options for the rule.
        files: ['src/**'],
        rules: {
          'no-restricted-imports': [
            'error',
            {
              paths: secretCompares,
              patterns: [
                {
                  group: ['@payloadcms/db-*'],
                  message:
                    'A package names no database adapter; the app passes one.',
                },
                primitiveParts,
                ...(onThePlatform ? [] : [platformImports, bareNextImports]),
              ],
            },
          ],
        },
      },
    ],
  }
}
