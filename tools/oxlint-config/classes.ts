import { existsSync } from 'node:fs'
import path from 'node:path'
import type { OxlintOverride } from 'oxlint'

import { plugin } from './base.ts'

const UI_STYLESHEET = 'packages/ui/src/styles/globals.css'

/**
 * Returns the UI package's stylesheet found from `dir` upward, or undefined
 * when no folder above it holds one.
 */
const findStylesheetFrom = (dir: string): string | undefined => {
  const file = path.join(dir, UI_STYLESHEET)
  const parent = path.dirname(dir)
  if (existsSync(file)) return file
  return parent === dir ? undefined : findStylesheetFrom(parent)
}

/**
 * The stylesheet every class is read against, the one oxfmt sorts by: the
 * UI package's in the workspace being linted, found from the package
 * linting upward, since this config is shared by more than one workspace;
 * else the one above this config, for a site that mounts the platform in a
 * folder of its own and lints its own packages.
 */
const STYLESHEET =
  findStylesheetFrom(process.cwd()) ??
  findStylesheetFrom(import.meta.dirname) ??
  path.join(process.cwd(), UI_STYLESHEET)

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

/** The block axis and sizes, which do not flip under a right-to-left language. */
const BLOCK_AXIS = [
  '^-?(?:m|p|scroll-m|scroll-p)[tb]-',
  '^-?(?:top|bottom)-',
  '^border-[tb](?:-|$)',
  '^(?:min-|max-)?[hw]-',
  '^size-',
]

/**
 * A class string against the stylesheet: a class unknown to Tailwind, two
 * that contradict, one twice or a v3 name is refused, and so is one not in
 * Tailwind's canonical form (`size-4`, not `h-4 w-4`), as its editor
 * extension says, or a physical one on the inline axis (`ml-2`, not
 * `ms-2`), unless an `rtl:` or `ltr:` variant beside it says it is meant.
 * Order is oxfmt's. shadcn's and better-auth-ui's generated copies are left
 * alone.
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
      'better-tailwindcss/enforce-logical-properties': [
        'error',
        { ignore: BLOCK_AXIS },
      ],
    },
  },
]

/** What the class rules read, among a config's top-level `settings`. */
export const classSettings = { 'better-tailwindcss': SETTINGS }
