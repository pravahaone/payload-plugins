import path from 'node:path'
import type { OxlintOverride } from 'oxlint'

import { plugin } from './base.ts'

/** The stylesheet every class is read against, the one oxfmt sorts by. */
const STYLESHEET = path.resolve(
  import.meta.dirname,
  '../../packages/ui/src/styles/globals.css',
)

// A workspace linted in parallel keeps the stylesheet's reader past 30 s.
process.env.SYNCKIT_TIMEOUT ??= '120000'

/** Every `className`, and the three helpers that take classes as arguments. */
const SETTINGS = {
  attributes: ['className', 'class'],
  callees: ['cn', 'clsx', 'cva'],
  // Tailwind resolves from this package; the stylesheet's imports from itself.
  cwd: import.meta.dirname,
  entryPoint: STYLESHEET,
}

/**
 * Classes that are not Tailwind's and are right: Payload's admin classes,
 * email markup's own, `not-prose`, the rich-text wrapper's, the toaster's.
 */
const NOT_TAILWIND = [
  '^(?:field-|nav__|popup-button-list__)',
  '^(?:email-card|email-inner|info|required|not-prose|payload-richtext|toaster)$',
]

/**
 * A class string against the stylesheet: a class unknown to Tailwind, two
 * that contradict, one twice or a v3 name is refused, and so is one not in
 * Tailwind's canonical form (`size-4`, not `h-4 w-4`), as its editor
 * extension says. Order is oxfmt's; the physical axis is `check:rtl`'s.
 * shadcn's and better-auth-ui's generated copies are left alone.
 */
export const classes: OxlintOverride[] = [
  {
    files: ['src/**/*.{ts,tsx}'],
    excludeFiles: ['src/components/ui/**', 'src/profile/better-auth-ui/**'],
    jsPlugins: [plugin.classes],
    rules: {
      'better-tailwindcss/no-unknown-classes': [
        'error',
        { ignore: NOT_TAILWIND },
      ],
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-deprecated-classes': 'error',
      'better-tailwindcss/enforce-canonical-classes': [
        'error',
        { collapse: true },
      ],
    },
  },
]

/** What the class rules read, among a config's top-level `settings`. */
export const classSettings = { 'better-tailwindcss': SETTINGS }
