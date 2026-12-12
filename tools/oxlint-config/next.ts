import type { OxlintConfig } from 'oxlint'

import { base, plugin, primitiveParts } from './base.ts'
import { classes, classSettings } from './classes.ts'
import { LINK_ROLES, ZONE_READS } from './tiers.ts'

/**
 * What `eslint-config-next`'s core-web-vitals and TypeScript configs held
 * the tree to, by oxlint's names: Next's rules, React's and the React
 * Compiler's, the accessibility five, and typescript-eslint's recommended.
 * Not carried: `react/jsx-uses-*` (oxlint's `no-unused-vars` reads JSX),
 * `react/no-deprecated` (`typescript/no-deprecated` names a deprecated API),
 * the compiler's `config` and `gating`, which check its own options, and
 * Next's `no-location-assign-relative-destination`, which oxlint lacks.
 */
const NEXT_RULES: OxlintConfig['rules'] = {
  'nextjs/google-font-display': 'warn',
  'nextjs/google-font-preconnect': 'warn',
  'nextjs/inline-script-id': 'error',
  'nextjs/next-script-for-ga': 'warn',
  'nextjs/no-assign-module-variable': 'error',
  'nextjs/no-async-client-component': 'warn',
  'nextjs/no-before-interactive-script-outside-document': 'warn',
  'nextjs/no-css-tags': 'warn',
  'nextjs/no-document-import-in-page': 'error',
  'nextjs/no-duplicate-head': 'error',
  'nextjs/no-head-element': 'warn',
  'nextjs/no-head-import-in-document': 'error',
  'nextjs/no-html-link-for-pages': 'error',
  'nextjs/no-img-element': 'warn',
  'nextjs/no-page-custom-font': 'warn',
  'nextjs/no-script-component-in-head': 'error',
  'nextjs/no-styled-jsx-in-document': 'warn',
  'nextjs/no-sync-scripts': 'error',
  'nextjs/no-title-in-document-head': 'warn',
  'nextjs/no-typos': 'warn',
  'nextjs/no-unwanted-polyfillio': 'warn',
  'import/no-anonymous-default-export': 'warn',
  'jsx-a11y/alt-text': ['warn', { elements: ['img'], img: ['Image'] }],
  'jsx-a11y/aria-props': 'warn',
  'jsx-a11y/aria-proptypes': 'warn',
  'jsx-a11y/aria-unsupported-elements': 'warn',
  'jsx-a11y/role-has-required-aria-props': 'warn',
  'jsx-a11y/role-supports-aria-props': 'warn',
  'react/display-name': 'error',
  'react/jsx-key': 'error',
  'react/jsx-no-comment-textnodes': 'error',
  'react/jsx-no-duplicate-props': 'error',
  'react/jsx-no-undef': 'error',
  'react/no-children-prop': 'error',
  'react/no-danger-with-children': 'error',
  'react/no-direct-mutation-state': 'error',
  'react/no-find-dom-node': 'error',
  'react/no-is-mounted': 'error',
  'react/no-render-return-value': 'error',
  'react/no-string-refs': 'error',
  'react/no-unescaped-entities': 'error',
  'react/require-render-return': 'error',
  'react/error-boundaries': 'error',
  'react/globals': 'error',
  'react/immutability': 'error',
  'react/incompatible-library': 'warn',
  'react/preserve-manual-memoization': 'error',
  'react/purity': 'error',
  'react/refs': 'error',
  'react/rules-of-hooks': 'error',
  'react/set-state-in-render': 'error',
  'react/static-components': 'error',
  'react/unsupported-syntax': 'warn',
  'react/use-memo': 'error',
  'no-array-constructor': 'error',
  'no-unused-expressions': 'warn',
  'no-var': 'error',
  'prefer-const': 'error',
  'prefer-rest-params': 'error',
  'prefer-spread': 'error',
  'typescript/no-duplicate-enum-values': 'error',
  'typescript/no-extra-non-null-assertion': 'error',
  'typescript/no-misused-new': 'error',
  'typescript/no-namespace': 'error',
  'typescript/no-non-null-asserted-optional-chain': 'error',
  'typescript/no-require-imports': 'error',
  'typescript/no-this-alias': 'error',
  'typescript/no-unnecessary-type-constraint': 'error',
  'typescript/no-unsafe-declaration-merging': 'error',
  'typescript/no-unsafe-function-type': 'error',
  'typescript/no-wrapper-object-types': 'error',
  'typescript/prefer-as-const': 'error',
  'typescript/prefer-namespace-keyword': 'error',
  'typescript/triple-slash-reference': 'error',
}

/**
 * Configuration for a Next.js application, and the base of a module's: a
 * module's views render inside the apps. Type-aware rules read each file
 * through its package's own `tsconfig.json`.
 */
export const next = (): OxlintConfig => ({
  ...base,
  plugins: ['typescript', 'react', 'nextjs', 'jsx-a11y', 'import'],
  options: { ...base.options, typeAware: true },
  settings: classSettings,
  rules: {
    ...base.rules,
    ...NEXT_RULES,
    'typescript/ban-ts-comment': 'warn',
    'typescript/no-empty-object-type': 'warn',
    'typescript/no-explicit-any': 'warn',
    'no-unused-vars': [
      'warn',
      {
        vars: 'all',
        args: 'after-used',
        ignoreRestSiblings: false,
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        destructuredArrayIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^(_|ignore)',
      },
    ],
    // The React Compiler skips a component these rules find unsafe, so a
    // finding is an error: the count of skipped components cannot grow back.
    'react/exhaustive-deps': 'error',
    'react/set-state-in-effect': 'error',
  },
  overrides: [
    ...classes,
    {
      // A link announced as a link, and the browser's zone read in one
      // place. The generated primitives and better-auth-ui's copies are
      // regenerated, never edited.
      files: ['src/**/*.{ts,tsx}'],
      excludeFiles: ['src/components/ui/**', 'src/profile/better-auth-ui/**'],
      jsPlugins: [plugin.syntax],
      rules: {
        'pravaha/link-roles': ['error', ...LINK_ROLES],
        'pravaha/zone-reads': ['error', ...ZONE_READS],
      },
    },
    {
      // The generated primitives are the one place a Base UI part is imported.
      files: ['src/**/*.{ts,tsx}'],
      excludeFiles: ['src/components/ui/**'],
      rules: {
        'no-restricted-imports': ['error', { patterns: [primitiveParts] }],
      },
    },
    {
      // The type-aware rules the sources hold at zero: a promise is awaited or
      // handed on, an async function awaits, a switch covers its union, only
      // errors are thrown, a type is imported as one, nothing deprecated is
      // called, and a search says what it means (`find` for one match,
      // `includes`, `startsWith`, an optional chain). Migrations are
      // generated.
      // `no-unnecessary-type-assertion` stays off: a module compiles with its
      // dev types, without them and in its site, and an assertion one of those
      // needs another calls redundant.
      files: ['src/**/*.{ts,tsx}'],
      excludeFiles: ['src/migrations/**'],
      rules: {
        'typescript/await-thenable': 'error',
        // `typeof import('x')` stays: it types an optional peer without
        // importing it.
        'typescript/consistent-type-imports': [
          'error',
          { disallowTypeAnnotations: false, fixStyle: 'inline-type-imports' },
        ],
        'typescript/no-base-to-string': 'error',
        'typescript/no-deprecated': 'error',
        'typescript/no-floating-promises': 'error',
        'typescript/no-import-type-side-effects': 'error',
        'typescript/no-misused-promises': [
          'error',
          { checksVoidReturn: { attributes: false } },
        ],
        'typescript/no-redundant-type-constituents': 'error',
        'typescript/only-throw-error': 'error',
        'typescript/prefer-find': 'error',
        'typescript/prefer-includes': 'error',
        'typescript/prefer-optional-chain': 'error',
        'typescript/prefer-promise-reject-errors': 'error',
        'typescript/prefer-string-starts-ends-with': 'error',
        'typescript/require-await': 'error',
        'typescript/restrict-template-expressions': 'error',
        'typescript/switch-exhaustiveness-check': [
          'error',
          { considerDefaultExhaustiveForUnions: true },
        ],
        'typescript/use-unknown-in-catch-callback-variable': 'error',
      },
    },
  ],
})
