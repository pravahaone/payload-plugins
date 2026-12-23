import type { OxlintOverride } from 'oxlint'

import { localApiAccess, plugin } from './base.ts'

/** Any import of a package or one of its subpaths, as a micromatch pattern. */
const getAny = (...packages: string[]) =>
  packages.flatMap((name) => [name, `${name}/**`])

/**
 * A Payload field is told by its kind with Payload's own guards, in a
 * module's sources and its tests alike.
 */
export const FIELD_SHAPE = {
  message:
    "A Payload field is told by payload/shared's guards: fieldAffectsData (a named field that holds data, never `ui`), fieldHasSubFields, tabHasName; or found by getFieldByPath or flattenTopLevelFields. An object that is not a field reads the key another way.",
  selector:
    "BinaryExpression[operator='in'][left.type='Literal'][left.value=/^(fields|name|tabs)$/]",
}

/**
 * A dev config keeps its migrations out of `src/`, which is built into
 * `dist/` and published: a package ships no migrations, the site makes them.
 */
export const DEV_MIGRATIONS = {
  message:
    'A dev config writes migrations under dev/ (dev/migrations), never src/: src/ is built and published.',
  selector:
    "Property[key.name='migrationDir'] Literal[value=/(^|\\/)src(\\/|$)/]",
}

/**
 * A search says what it asks, as Payload's own code does: `some` for
 * whether one matches, `find` for the one, `findIndex` only for an index
 * kept. In a module's sources and its tests alike.
 */
export const SEARCHES = [
  {
    message:
      'Whether one matches is `some`: a `find` read only for whether it found something hides the question.',
    selector:
      ":matches(IfStatement, ConditionalExpression, WhileStatement) > CallExpression.test[callee.property.name='find'], UnaryExpression[operator='!'] > CallExpression[callee.property.name='find'], CallExpression[callee.name='Boolean'] > CallExpression[callee.property.name='find'], BinaryExpression[right.name='undefined'] > CallExpression.left[callee.property.name='find'], CallExpression[callee.property.name=/^(toBeDefined|toBeUndefined|toBeTruthy|toBeFalsy)$/] > MemberExpression.callee > CallExpression.object[callee.name='expect'] > CallExpression[callee.property.name='find']",
  },
  {
    message:
      'Whether one matches is `some`: a `filter` counted against zero, a `findIndex` against -1, or a `map` then `includes` builds what the answer does not need.',
    selector:
      "BinaryExpression[right.value=0] > MemberExpression.left[property.name='length'] > CallExpression.object[callee.property.name='filter'], BinaryExpression[right.type='UnaryExpression'][right.argument.value=1] > CallExpression.left[callee.property.name='findIndex'], CallExpression[callee.property.name='includes'] > MemberExpression.callee > CallExpression.object[callee.property.name='map']",
  },
]

/** What no module's sources do, in any tier, nor `@pravahaone/next`'s. */
export const EVERY_TIER = [
  FIELD_SHAPE,
  ...SEARCHES,
  localApiAccess,
  {
    message:
      'A plugin takes its inputs as options; process.env is read by @pravahaone/core/env alone, a NEXT_PUBLIC_* literal excepted.',
    selector:
      "MemberExpression[object.name='process'][property.name='env']:not(MemberExpression[property.name=/^NEXT_PUBLIC_/] > MemberExpression.object)",
  },
  {
    message:
      "A request as the signed-in person goes through Payload's requests (@payloadcms/ui/shared) in a panel, or @pravahaone/core/api's send or read in the headless tier.",
    selector:
      "CallExpression[callee.name='fetch'] > ObjectExpression > Property[key.name='credentials']",
  },
  {
    message:
      "A Local API call given a context, a locale or a fallback locale writes it onto the request it is given, for every later call and every later document of a bulk write: pass isolateObjectProperty(req, 'context') or isolateObjectProperty(req, ['fallbackLocale', 'locale']), as Payload's restoreVersion does.",
    selector:
      "CallExpression[callee.property.name=/^(count|create|delete|duplicate|find|findByID|findDistinct|findGlobal|findGlobalVersions|findVersionByID|findVersions|update|updateGlobal)$/]:not([callee.object.property.name='db']) > ObjectExpression:has(> Property[key.name=/^(context|fallbackLocale|locale)$/]) > Property[key.name='req'][value.type=/^(Identifier|MemberExpression)$/]",
  },
  {
    message:
      "A Local API write whose document is thrown away passes `depth: 0`: without it Payload populates every relationship to the config's default depth for no reader. Its hooks get the document at that depth, so they take a relationship's id (getId) and read what else they need.",
    selector:
      "ExpressionStatement > AwaitExpression > CallExpression:matches([callee.object.name='payload'], [callee.object.property.name='payload'])[callee.property.name=/^(create|update|updateGlobal)$/] > ObjectExpression:not(:has(> Property[key.name='depth'])):not(:has(> SpreadElement))",
  },
  {
    message:
      "A collection hook names its document, CollectionBeforeChangeHook<Post>, not Payload's `any` default; TypeWithID & { … } where it serves any collection.",
    selector:
      'TSTypeReference[typeName.name=/^Collection(BeforeChange|AfterChange|BeforeValidate|BeforeRead|AfterRead|AfterDelete)Hook$/]:not([typeArguments])',
  },
]

/** What a panel (`src/client`) draws with Payload's controls; a file picker has none. */
const PANELS = [
  {
    message:
      "A panel's controls are @payloadcms/ui's (Button, TextInput, TextareaInput, CheckboxInput, SelectInput).",
    selector:
      "JSXOpeningElement[name.name=/^(button|select|textarea)$/], JSXOpeningElement[name.name='input']:not(:has(JSXAttribute[name.name='type'][value.value='file']))",
  },
  {
    message:
      "A panel reads with Payload's usePayloadAPI and keeps a request's pending state in a React transition, as Payload's own plugins do, so it asks its app for no query client.",
    selector: 'ImportDeclaration[source.value=/^@tanstack\\/react-query/]',
  },
  {
    message:
      "useCurrentUser and useReaderZone read through the query client only pravaha() provides; a panel reads the signed-in user with @payloadcms/ui's useAuth.",
    selector:
      "ImportDeclaration[source.value='@pravahaone/core/react'] ImportSpecifier[imported.name=/^(useCurrentUser|useReaderZone)$/]",
  },
]

/** What the tier rule reads, among a config's top-level `settings`. */
export const tierSettings = {
  'boundaries/dependency-nodes': ['import', 'dynamic-import', 'export'],
  'boundaries/elements': [
    { pattern: 'src/client/react', type: 'headless' },
    { pattern: 'src/api', type: 'api' },
    { pattern: 'src/client', type: 'view' },
    { pattern: 'src/react', type: 'view' },
    { pattern: 'src/server', type: 'page' },
    { pattern: 'src/admin', type: 'admin' },
    { pattern: 'src/rsc', type: 'admin' },
    { pattern: 'src/email', type: 'email' },
    { pattern: 'src', type: 'plugin' },
  ],
}

/**
 * What each tier of a package may import, by the folder under `src/` its
 * module sits in, the server plugin's included:
 *
 * - `view` (`src/client`, `src/react`) is the view tier; a module's
 *   sections are `@pravahaone/next`'s, which no tier imports.
 * - `headless` (`src/client/react`) is framework-free: the providers and
 *   hooks any React app mounts, over the package's requests.
 * - `api` (`src/api`) is the requests themselves, plain functions any site
 *   calls: no React, and nothing of the tiers that are.
 * - `page` (`src/server`) is the sections' server half, the queries and
 *   server components a page mounts. A package with no section has no
 *   `src/server`: its server code is the plugin's.
 * - `admin` (`src/rsc`, and `src/admin`, which no package here has) is the
 *   admin components the panel renders on the server; it and `email`
 *   (`src/email`) are React by nature. The admin components the panel
 *   renders in the browser sit in `src/client`, typed `view`.
 * - `plugin` is everything else: the server plugin, framework-free.
 *
 * Only the view tier imports `@pravahaone/ui`; only it and `page` import `next` or
 * `next-intl`; React (`react`, `react-dom`, `lucide-react`) is for the view
 * tiers, `admin` and `email`. A deep or undeclared import of another
 * package does not resolve under TypeScript, which reads the `exports` map,
 * and `knip` names an undeclared one.
 */
export const tiers: OxlintOverride[] = [
  {
    files: ['src/**/*.{ts,tsx,mts,mjs,js}'],
    jsPlugins: [plugin.boundaries],
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          checkAllOrigins: true,
          checkUnknownLocals: true,
          default: 'allow',
          policies: [
            {
              disallow: { dependency: { source: getAny('@pravahaone/next') } },
              from: { element: { type: '*' } },
              message:
                'A module never imports @pravahaone/next; the binding imports the modules.',
            },
            {
              disallow: { dependency: { source: getAny('@pravahaone/ui') } },
              from: { element: { type: '!view' } },
              message:
                'Only the view tier imports @pravahaone/ui, the site tier.',
            },
            {
              disallow: {
                dependency: {
                  source: getAny('react', 'react-dom', 'lucide-react'),
                },
              },
              from: { element: { type: '{page,plugin}' } },
              message:
                'React is for the view tiers, admin components and mail; the server plugin is framework-free.',
            },
            {
              disallow: {
                dependency: {
                  source: [
                    ...getAny('react', 'react-dom', 'lucide-react'),
                    '@tanstack/react-*',
                    '@tanstack/react-*/**',
                    'better-auth/react',
                    ...getAny('@pravahaone/*/client', '@pravahaone/*/react'),
                  ],
                },
              },
              from: { element: { type: 'api' } },
              message:
                "A package's requests (src/api) are plain functions any app calls; React and the tiers built on it stay out.",
            },
            {
              disallow: {
                to: {
                  element: { type: '{headless,view,admin,email}' },
                },
              },
              from: { element: { type: 'api' } },
              message:
                "A package's requests (src/api) are plain functions any app calls; React and the tiers built on it stay out.",
            },
            {
              disallow: { dependency: { source: getAny('next', 'next-intl') } },
              from: { element: { type: '!{view,page}' } },
              message:
                'Only the view tier and src/server import next or next-intl; the server plugin and the headless tier are framework-free.',
            },
          ],
        },
      ],
    },
  },
  {
    // `process.env` is read by `@pravahaone/core/env` alone; a
    // `NEXT_PUBLIC_*` literal is a constant Next inlines at build. A
    // request as the signed-in person goes through Payload's `requests` in
    // a panel, as Payload's own panels do, or core's `send` and `read` in
    // the headless tier, never a `fetch` that sets its own credentials.
    files: ['src/**/*.{ts,tsx,mts,mjs,js}'],
    jsPlugins: [plugin.syntax],
    rules: { 'pravaha/restricted-syntax': ['error', ...EVERY_TIER] },
  },
  {
    // A panel draws Payload's controls, which follow the panel's theme,
    // its dark mode and its focus. A later override's options replace an
    // earlier one's, so the panels' list repeats every tier's.
    files: ['src/client/**/*.tsx'],
    excludeFiles: ['src/client/react/**'],
    jsPlugins: [plugin.syntax],
    rules: {
      'pravaha/restricted-syntax': ['error', ...EVERY_TIER, ...PANELS],
    },
  },
]

/**
 * A link is announced as a link: Base UI's `Button` with
 * `nativeButton={false}` gives what it renders `role="button"`, an anchor
 * included, and the registry's pagination links are built the same way.
 * A link that looks like a button is the link with `buttonVariants(...)`.
 */
export const LINK_ROLES = [
  {
    message:
      "A Button with nativeButton={false} gives the link it renders a button's role; render the link itself with buttonVariants(...).",
    selector:
      "JSXOpeningElement:has(JSXAttribute[name.name='nativeButton'] > JSXExpressionContainer > Literal[value=false]) > JSXAttribute[name.name='render'] > JSXExpressionContainer > JSXElement > JSXOpeningElement[name.name=/^(a|Link)$/]",
  },
  {
    message:
      "The registry's pagination links render a page link as a button; use Link with buttonVariants(...).",
    selector:
      'ImportDeclaration[source.value=/components\\/ui\\/pagination/] > ImportSpecifier[imported.name=/^Pagination(Link|Next|Previous)$/]',
  },
]

/**
 * The browser's zone is read in one place, shared's `getBrowserZone()`: a
 * section that reads it itself shows a time on the clock of wherever it
 * rendered, the server's on the first paint.
 */
export const ZONE_READS = [
  {
    message:
      "Read the browser's zone with getBrowserZone() from @pravahaone/shared, not resolvedOptions().timeZone.",
    selector:
      "MemberExpression[property.name='timeZone'][object.type='CallExpression'][object.callee.property.name='resolvedOptions']",
  },
  {
    message:
      "Read the browser's zone with getBrowserZone() from @pravahaone/shared, not resolvedOptions().timeZone.",
    selector:
      "VariableDeclarator[init.type='CallExpression'][init.callee.property.name='resolvedOptions'] > ObjectPattern > Property[key.name='timeZone']",
  },
]
