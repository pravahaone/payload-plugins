import { fileURLToPath } from 'node:url'
import { defineConfig } from 'oxfmt'

// The one config every workspace formats by: oxfmt takes the nearest config
// file and none keeps its own.
export default defineConfig({
  printWidth: 80,
  semi: false,
  singleQuote: true,
  // Framework and third-party imports, then Payload, then the platform's
  // packages, then the workspace's own `@/` modules and relative ones, with
  // a blank line between those four bands. The first custom group whose
  // pattern matches an import is its group.
  sortImports: {
    newlinesBetween: false,
    customGroups: [
      { groupName: 'react', elementNamePattern: ['react', 'react/**'] },
      { groupName: 'next', elementNamePattern: ['next', 'next/**'] },
      { groupName: 'payloadcms', elementNamePattern: ['@payloadcms/**'] },
      {
        groupName: 'payload-config',
        elementNamePattern: ['@payload-config', '@payload-config/**'],
      },
      {
        groupName: 'payload-types',
        elementNamePattern: ['@/payload-types', '@/payload-types/**'],
      },
      { groupName: 'payload', elementNamePattern: ['payload', 'payload/**'] },
      { groupName: 'pravaha', elementNamePattern: ['@pravahaone/**'] },
      {
        groupName: 'plugins',
        elementNamePattern: ['@/plugins', '@/plugins/**'],
      },
      {
        groupName: 'adapters',
        elementNamePattern: ['@/adapters', '@/adapters/**'],
      },
      {
        groupName: 'providers',
        elementNamePattern: ['@/providers', '@/providers/**'],
      },
      { groupName: 'fields', elementNamePattern: ['@/fields', '@/fields/**'] },
      {
        groupName: 'utilities',
        elementNamePattern: ['@/utilities', '@/utilities/**'],
      },
      {
        groupName: 'collections',
        elementNamePattern: ['@/collections', '@/collections/**'],
      },
      {
        groupName: 'globals',
        elementNamePattern: ['@/globals', '@/globals/**'],
      },
      {
        groupName: 'components-ui',
        elementNamePattern: ['@/components/ui', '@/components/ui/**'],
      },
      {
        groupName: 'components',
        elementNamePattern: ['@/components', '@/components/**'],
      },
    ],
    groups: [
      'builtin',
      'react',
      'next',
      'external',
      { newlinesBetween: true },
      'payloadcms',
      'payload-config',
      'payload-types',
      'payload',
      { newlinesBetween: true },
      'pravaha',
      { newlinesBetween: true },
      'plugins',
      'adapters',
      'providers',
      'fields',
      'utilities',
      'collections',
      'globals',
      'components-ui',
      'components',
      ['internal', 'subpath'],
      ['parent', 'sibling', 'index'],
      'unknown',
    ],
  },
  sortPackageJson: {},
  // Classes in Tailwind's order for this project's stylesheet, which holds
  // the theme's tokens and the identity utilities; without it each is
  // unknown and sorted to the front. Absolute, since oxfmt's API resolves a
  // relative path against the working directory.
  sortTailwindcss: {
    stylesheet: fileURLToPath(
      new URL('./packages/ui/src/styles/globals.css', import.meta.url),
    ),
    functions: ['clsx', 'cn', 'cva'],
  },
  ignorePatterns: [
    // Generated, vendored or locked by hash: kept as their source writes them.
    '**/payload-types.ts',
    '**/*.generated.ts',
    '**/src/migrations/**',
    'registry.json',
    '**/importMap.js',
    '**/app/(payload)/**',
    '**/components/ui/*.tsx',
    'packages/next/src/profile/better-auth-ui/**',
    'apps/starter/access-matrix.md',
    '**/pnpm-lock.yaml',
    '**/docs/**',
    '.tmp',
    '**/temp',
    '**/build',
    '**/dist/**',
  ],
})
