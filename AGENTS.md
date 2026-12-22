# Payload plugins: a guide for coding agents

This repository holds plugins for Payload CMS 4, one package each under
`packages/`, in one pnpm and Turborepo workspace, MIT. A Payload app
installs a plugin beside its own code, from npm (`README.md`, "Install").
The Pravaha platform is built on these plugins,
but no plugin needs that platform.

`README.md` lists the plugins and `CONTRIBUTING.md` has the rules for a pull
request. Each package's README has its options, collections and endpoints.

Your work reaches this repository through a person who has read it and can
explain it. The AI policy at <https://github.com/pravahaone/.github> says
what is asked of them, so leave them something they can check: a small
change, the commands you ran and what they printed.

## Layout

- `packages/<name>`: a plugin, published as `@pravahaone/payload-<name>`.
  `src/plugin.ts` is the plugin function and `src/options.ts` its options.
  `src/translations/` holds the admin panel's strings and `messages/` the
  strings for pages. `dev/` has a Payload config of the plugin's own, for
  its generated types and its integration tests. Unit tests are in `test/`
  and integration tests in `test/int`.
- `packages/shared` (`@pravahaone/shared`): what the plugins share and
  Payload does not provide. It is not a plugin. Its main entry is safe in a
  browser, `./payload` is the server's half, `./zones` the time zone
  arithmetic.
- `packages/fields` (`@pravahaone/payload-fields`): single-value fields any
  Payload config can take, one subpath each.
- `apps/docs`: the documentation site, one guide per plugin in
  `content/docs/<name>.mdx` (or a folder `content/docs/<name>/` whose
  first page is `index.mdx`) and the API reference generated from the
  sources. A change to what a plugin does changes its guide in the same
  commit.
- `tools/oxlint-config`, `tools/typescript-config`: the lint and TypeScript
  configs every package extends. `tools/scripts`: the format check, the
  install check, the generator of a plugin's fallback types and the release
  script. oxfmt reads the root `oxfmt.config.ts`.

## Commands

Run them from the root.

| Command                  | What it does                                                               |
| ------------------------ | -------------------------------------------------------------------------- |
| `pnpm install`           | Installs the workspace                                                     |
| `pnpm check`             | Each package's checks: its types, its untyped build and its fallback types |
| `pnpm check:types`       | The type check in every package                                            |
| `pnpm lint`              | oxlint in every package; `pnpm lint:fix` fixes what it can                 |
| `pnpm format:check`      | oxfmt over the files git tracks; `pnpm format` rewrites them               |
| `pnpm test:unit`         | The unit tests. They need no database                                      |
| `pnpm test:int`          | The integration tests. They need a PostgreSQL server                       |
| `pnpm test`              | `test:unit` and `test:int` in every package                                |
| `pnpm test:scripts`      | The tests of the scripts under `tools/scripts`                             |
| `pnpm build`             | Builds every package into its `dist/`                                      |
| `pnpm check:options`     | Each README's options table against its plugin's options type              |
| `pnpm check:install`     | Packs what publishes and installs it into a bare project; needs npm        |
| `pnpm clean`             | Removes build output and caches                                            |
| `pnpm release <version>` | Cuts a release; see `CONTRIBUTING.md`. The maintainer's, not yours         |

For one package, filter by its name:
`pnpm --filter @pravahaone/payload-location test:unit`. A plugin's own
`check` script runs every type check it has, and `generate:types` rewrites
`dev/payload-types.ts` from its `dev/` config.

Before you say a change works, run `pnpm check`, `pnpm lint`,
`pnpm format:check` and `pnpm test:unit`. `.github/workflows/test.yml` runs
the same, then `pnpm check:install`.

## A plugin is portable

Design each plugin for a Payload app that has never heard of the platform.

1. **Payload first.** Before you design or write anything, read how Payload
   or one of its first-party plugins already does it, in the installed
   source under `node_modules/`, and take that shape. Say in the commit or
   the pull request what you found, and why where a plugin differs.
2. **A plugin's surface is Payload's.** Its options object, its
   collections and endpoints, Payload's error bodies and
   `config.i18n.translations`. Nothing in it assumes the platform or one
   front end: no import of `@pravahaone/core`, no page components, no
   Next.js route. The lint config (`pravahaModule()` in a package's
   `oxlint.config.ts`) refuses the import.
3. **No plugin imports another plugin's internals.** Import another
   plugin only through an entry its manifest's `exports` names, and declare
   it as a peer. What several plugins need and Payload lacks goes to
   `packages/shared`, once it is more than a few lines.
4. **Options.** A plugin is `definePlugin<Options>` from `payload`. It
   takes everything as options, and reads no environment variable. It
   refuses an option it cannot use by throwing at config time, and warns
   through `payload.logger` at init. Who may do what arrives as functions
   the app passes (`access` in the options), named for the permission each
   makes. An app changes a collection through an override,
   `({ defaultCollection }) => CollectionConfig`. The README's options
   table names every option and says which are required.
5. **Refusals.** A server names what it refuses by a message key, with
   `createRefusalError` and `createRefusalResponse` from `@pravahaone/shared/payload`, and
   the page words it in the reader's language. Do not return an English
   sentence from an endpoint.
6. **Translations.** The admin panel's strings are the plugin's namespace
   in `src/translations/languages/<language>.ts`, each file typed against
   English, merged into the config for the languages the app enables. The
   strings for pages are `messages/<locale>.json`, with the same keys in
   every locale. A new key is worded in every file.
7. **Dependencies.** `payload`, React and every `@payloadcms/*` package a
   plugin imports are peers (`catalog:peers`), the app's copies, with
   `catalog:payload` as the dev dependency the workspace builds against. A
   choice of implementation (storage, a mail or SMS provider, captcha) is
   the app's: use Payload's slot where one exists, otherwise take a function
   as an option. When you add a dependency, say what an app's install gains.
8. **Everything reachable is API.** An app can import whatever a plugin
   exports. Give every export JSDoc, keep a helper meant for the plugin
   alone unexported, and call a break a break (`!` in the commit header).
9. **No module-level registries.** What one plugin registers with another
   is kept on Payload's config, as content's registry is on
   `config.custom`, never in a variable at module scope.
10. **Types.** No `@/` alias and no import of an app's generated types:
    documents are typed through Payload's `GeneratedTypes`, with the
    package's `dev/payload-types.ts` supplying it inside the package. A JSON
    import carries `with { type: 'json' }`, and a module of Next is imported
    by its file (`next/cache.js`), so the build loads under Node without a
    bundler. `next/navigation` alone keeps its bare name, imported where it
    is used (`await import`), since Turbopack swaps it by that name.
11. **Names and comments.** Files and folders are kebab-case. A comment
    states the rule the code follows, never its history.
12. **Interactive parts come from the registry, whole.** A menu, dialog,
    popover, sheet, tabs, combobox, tooltip, accordion, or anything else
    that opens, closes, holds focus or answers keys is the generated
    component in `packages/ui/src/components/ui/`, used with all of its
    parts: its trigger, its content, its link, its close. Do not put your
    own element in the place of one part, do not import `@base-ui/react`
    outside that folder, and do not set `role`, `aria-expanded` or key
    handlers by hand. The sign-in and security screens are better-auth-ui's
    in the same way: a step of ours never reads or steers the library's form
    from outside. When the generated component cannot do what is needed,
    stop and ask the maintainer before writing; the answer is usually a
    newer registry item, an option on a part, or a smaller design. A
    departure he accepts carries a comment with his reason and a browser
    test of the component's standard behavior: it opens, it closes on an
    outside press, on Escape and when a link in it is followed, and focus
    returns.

## Add a plugin

1. Copy the shape of a small one, `packages/location`: `package.json`
   (`exports` on `src/` for the workspace, `publishConfig.exports` on
   `dist/` for the tarball), the `tsconfig` files, `.swcrc`,
   `oxlint.config.ts`, the two vitest configs.
2. Write `src/options.ts` and `src/plugin.ts`, then the collections.
3. Add `src/translations/` for the panel and `messages/` for pages, in
   every language the other plugins ship.
4. Add `dev/payload.config.ts`, run the package's `generate:types`, and
   write tests in `test/` and `test/int`.
5. Write the README: what the plugin adds, the options table, the
   collections and endpoints, and whether the job queue must run. Write its
   guide in `apps/docs/content/docs/<name>.mdx`, or as a folder `<name>/`
   with an `index.mdx` and its own `meta.json` when it runs to several
   pages, and list it in `apps/docs/content/docs/meta.json`.
6. Add the folder's name to the scopes in `commitlint.config.ts` and a row
   to the table in the root `README.md`.
7. Run `pnpm install` and commit the lockfile with the package.

Leave `private` and `publishConfig` as the package you copied has them:
which packages go to npm is the maintainer's decision.

## Upstream guides

The installed source comes first: versions are pinned and Payload 4 is a
beta, so read the package under `node_modules/` for what the code does, and
these guides only to find your way. Ours are under `apps/docs/content/docs/`.
Where an index lists one per release line, read the line pinned here.

- Payload: <https://payloadcms.com/llms.txt>, an index per major version.
- Next.js: <https://nextjs.org/llms.txt>, names an index per major version.
- Stripe: <https://docs.stripe.com/llms.txt>, its guides and advice for agents.
- Vitest: <https://vitest.dev/llms.txt>, its guides and config options.

A package may have its own `AGENTS.md` with the guides of the libraries it
alone uses; read it when you work there.

## Comments

Doc and inline comments follow "Comments" in `CONTRIBUTING.md`: the first
sentence by kind, "the plugin" and "the app" as it defines them, Payload's
terms, no file headers, no history and no plans, wrapped at 80. The
platform's `tools/scripts/check-comments.mjs` checks them.

Write comments, test titles and docs with plain punctuation: commas, colons
and full stops.

## Names

Names follow "Names" in `CONTRIBUTING.md`: a function is a verb and its
object, one verb for one meaning from its table, no articles, no
shorthand, and a file named for its main export in kebab-case.
The platform's `tools/scripts/check-file-names.mjs` checks the files.

## Commits

Follow the commit rules in
[CONTRIBUTING.md](CONTRIBUTING.md#commit-messages). Squash your working
commits into logical ones and rebase on `main` before you hand work in.

Do not push, tag or release; those are the maintainer's.
