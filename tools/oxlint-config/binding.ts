import type { OxlintConfig } from 'oxlint'

import { plugin, primitiveParts, secretCompares } from './base.ts'
import { next } from './next.ts'
import { EVERY_TIER } from './tiers.ts'

/**
 * A relative import, which resolves to a file of the importing package. As
 * micromatch reads them: a leading `./` is dropped from a pattern, and `**`
 * crosses no `..`, so each depth is named.
 */
const RELATIVE = ['.{,.}/**', '../../**', '../../../**', '../../../../**']

/**
 * Configuration for `@pravahaone/next`, the binding to Next.js. Each folder under `src/` holds one module's sections, a
 * section tier: it reaches the module through its published entries and another module's sections through
 * `@pravahaone/next/<module>`, never by a relative path out of its folder,
 * which is what lets the registry carry a section to a site as a
 * file. The rules every module's sources keep hold here too.
 */
export const pravahaNext = (): OxlintConfig => {
  const config = next()
  return {
    ...config,
    settings: {
      ...config.settings,
      'boundaries/dependency-nodes': ['import', 'dynamic-import', 'export'],
      'boundaries/elements': [
        { capture: ['module'], pattern: 'src/*', type: 'sections' },
      ],
    },
    rules: {
      ...config.rules,
      // App Router code; there is no `pages` directory for the rule to find.
      'nextjs/no-html-link-for-pages': 'off',
    },
    overrides: [
      ...(config.overrides ?? []),
      {
        files: ['src/**/*.{ts,tsx,mts,mjs,js}'],
        jsPlugins: [plugin.boundaries, plugin.syntax],
        rules: {
          'boundaries/dependencies': [
            'error',
            {
              default: 'allow',
              policies: [
                {
                  disallow: {
                    dependency: { source: RELATIVE },
                    to: {
                      element: {
                        captured: { module: '!{{ from.captured.module }}' },
                        type: 'sections',
                      },
                    },
                  },
                  from: { element: { type: 'sections' } },
                  message:
                    "A module's sections reach another module's through @pravahaone/next/<module>, never by a relative path.",
                },
              ],
            },
          ],
          'pravaha/restricted-syntax': ['error', ...EVERY_TIER],
        },
      },
      {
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
                {
                  // The admin tier stays in the module and out of the site's
                  // bundle; the headless tier (`./client/react`) is the binding's.
                  // Spelled without a look-ahead, which oxlint's regex refuses.
                  regex:
                    '^@pravahaone/[^/]+/client(?:/(?:|r|re|rea|reac|[^r].*|r[^e].*|re[^a].*|rea[^c].*|reac[^t].*|react[^/].*))?$',
                  message:
                    "A section or view draws no module's admin components (`./client`); the requests are `./api` and the hooks `./client/react`.",
                },
                primitiveParts,
              ],
            },
          ],
        },
      },
      {
        files: ['scripts/**', 'test/**'],
        rules: { 'no-console': 'off' },
      },
      {
        // react-pdf's `Image` takes no `alt` prop to give it.
        files: ['src/**/pdf/**'],
        rules: { 'jsx-a11y/alt-text': 'off' },
      },
    ],
  }
}
