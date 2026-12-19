# Contributing to the Payload plugins

This file says how to set up, where a change belongs, what a pull request
must pass and how a release is cut.

## Set up

You need Node and pnpm at the versions `.node-version` and the root
`package.json` name.

```shell
git clone https://github.com/pravahaone/payload-plugins.git
cd payload-plugins
pnpm install
```

## Where a change belongs

- In a plugin, here, when any Payload app could use it: a collection, a
  field, an endpoint, an option. A plugin imports nothing from the
  platform and assumes no particular front end.
- In the platform, the [pravaha](https://github.com/pravahaone/pravaha)
  repository, when it is about putting plugins together into a site: the
  config that assembles them, the pages, the theme and the reference app.

A change that needs both is two pull requests. The one here goes first.

## Before a pull request

```shell
pnpm check
pnpm lint
pnpm format:check
pnpm test:unit
```

`pnpm format` fixes what the format check reports.
`.github/workflows/test.yml` runs all four on every pull request.

`.github/workflows/upstream.yml` runs the same suites once a day against
what a release does not take yet: Payload's newest canary in one leg, and
the newest releases of every other dependency, with the vitest
prerelease, in the other (`tools/scripts/upstream.mjs`). It changes
nothing in the repository and runs on no pull request; a failure there is
a warning of what the next update will need, not a reason to hold a merge.

Keep a pull request to one change, and say in its description what you ran.

## Adding a language

The plugins ship English and Spanish. To add a language to a plugin, add
its file beside the English one and register it where the English one is:

- **Pages:** `messages/<code>.json`, and its line in `MESSAGES` in
  `src/messages.ts`.
- **Mail and text messages:** `messages/email/<code>.json` or
  `messages/sms/<code>.json`, imported and added to `MESSAGES` in the
  loader that imports `en.json` from that folder (`src/email/messages.ts`,
  `src/sms/build-sms-body.ts`; the payment plugin's is
  `src/email/report-not-found.tsx`).
- **Admin panel:** `src/translations/languages/<code>.ts`, shaped as
  `es.ts`, under the code Payload gives the language, imported and added
  to `translations` in `src/translations/index.ts`.

Nothing else names a language. `node tools/scripts/check-locales.mjs` in
the platform holds every language present to the English file: the same
keys, the same placeholders, messages that compile, and no copy of
English.

## Comments

A doc comment is read by a developer who knows Payload, has never seen
this repository, and meets it in an editor hover or in the API reference.
Both show the first sentence first, so it stands on its own.

- **The first sentence, by kind.** A constant, type, collection or field
  config, block, endpoint or component opens with a noun phrase ("The
  `locations` collection, for …"). A function, React hook or Payload hook
  opens with a verb in the third person ("Returns the main location, or
  null when there is none."). An option property is a noun phrase, or
  "Whether …" for a boolean or a permission.
- **Names.** "The plugin" for this package, "the app" for the Payload app
  that installs it, and another plugin by its name ("the content
  plugin"). A comment names no app that uses the plugin.
- **Terms.** Payload's terms as Payload uses them. A term of this
  repository is defined in a clause the first time a file uses it, or
  linked with `{@link Name}`. An option's value is written as the option
  ("when `pages` is `'module'`"), never as a nickname for it.
- **Order.** The first sentence; when it applies; what the caller must
  know (when it returns null or throws, whether it reads with
  `overrideAccess`, its side effects); then the reason for a choice that
  is not obvious, in one sentence. No history, nothing on what other files
  do with it, no fact twice, no restating the name.
- **Tags.** `@default` on every optional option property that has a
  default, and a comment of its own on each nested property. `@example`
  on a plugin function and on any export whose call is not obvious.
  `{@link}` for terms, `@see` for a Payload docs page, `@deprecated` with
  the replacement. No `@returns` and no `@internal`; `@param` only for a
  positional argument whose name and type do not say what it is.
- **Length.** One line where it can be, and at most four lines of prose
  after the first sentence. Longer only for a contract, an invariant the
  code keeps or a trap, each in a paragraph of its own.
- **Inline comments** say only what the code cannot show (a trap, an
  order that matters, a rule from an outside specification), in one or
  two lines, with the reason. A tool's marker (`// server-strings:` and
  the like) keeps its form.
- **No file headers.** An entry file that needs a description gets a doc
  comment with `@packageDocumentation`.
- **Width and words.** Wrap at 80 columns, as the code is. Use the words a
  developer outside this project uses, with no shorthand of ours and no
  figure of speech: "A failed or missing check never stops a save."
- **What the code does now.** A comment says what the thing is, how it
  behaves and what its caller must know. A product decision, a plan, a
  promise or what the thing is not has no place in it; a fact behind such
  a sentence that a developer can use goes once into the plugin's page in
  `apps/docs`.

The test for each comment: would a developer who has never seen this
repository, reading only this comment in an editor hover, know what the
thing is and when to use it?

A comment in `pnpm-workspace.yaml` is at most two lines. It says why its
line differs from the default or the latest version, and what would let
it go, with a link where an upstream issue exists; the rules it departs
from are under [Dependencies](#dependencies).

The platform's `tools/scripts/check-comments.mjs`, which its `pnpm check`
runs over this repository too, reports a
comment that carries history (an issue number, a date, a path into a
`docs` folder) and a file of 50 lines or more whose comment lines are
more than 30 % of its non-blank lines. `options.ts` and `types.ts` are
not counted: each of their properties carries a doc comment.

## Names

A name is read by a developer who knows Payload, has never seen this
repository, and meets it in a stack trace or an import.

1. A function is named for what it does: a verb and its object. Not a
   sentence, a condition or a noun phrase.
2. No article (`a`, `an`, `the`) in a name.
3. One verb for one meaning, from the table below.
4. A field's `validate` function says what it validates
   (`validateWholeAmount`). A function that answers yes or no starts with
   `is`, `has`, `can`, `should` or `needs`.
5. One thing has one name in every package, and two names in one file
   differ by more than an article or one letter.
6. No shorthand of this project and no figure of speech.
7. A file is named for its main export, in kebab-case.
8. A function that returns a value read from its argument is `get…`,
   never `…Of`: `getTimeZone(location)`, not `timeZoneOf(location)`.

The rules hold for helpers in tests, `tools/`, scripts and workflows too.
A test's title is a sentence, not a name.

| Meaning                                                | Verb                                        |
| ------------------------------------------------------ | ------------------------------------------- |
| Writes a value onto the document being saved           | `set…`                                      |
| Rewrites a value into its stored form                  | `normalize…`                                |
| Keeps two places equal                                 | `sync…`                                     |
| Stops an operation by throwing, naming what must hold  | `assert…` (`assertNoRegistrations`)         |
| Returns a value or throws                              | `require…`                                  |
| Makes something true by writing                        | `ensure…`                                   |
| Takes a database row lock, and nothing else            | `lock…`                                     |
| Tells a person                                         | `send…`                                     |
| Writes down what happened                              | `record…`                                   |
| Loads documents from the database                      | `get…`                                      |
| Searches a structure it is given, and may find nothing | `find…`                                     |
| Fetches from the browser                               | `fetch…`                                    |
| Answers whether the request's user may do something    | `can…`                                      |
| Drops a cached page                                    | `revalidate…`                               |
| Queues a job                                           | `queue…`                                    |
| Returns a value read from its argument                 | `get…`                                      |
| Builds something new                                   | `build…` or `create…`                       |
| Makes a collection                                     | `create<Things>Collection`                  |
| Reads a plugin's options or loads its messages         | `get<Plugin>Options`, `get<Plugin>Messages` |
| Builds a path                                          | `build<Thing>Path`                          |

A field factory keeps its noun, and a permission's key in an `access`
option is not a function's name: both stay as they are.

The platform's `tools/scripts/check-file-names.mjs`, which its `pnpm check`
runs over this repository too, holds every file and directory a package
ships to kebab-case.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), as
Payload writes them. `commitlint.config.ts` has the rules and CI checks
every commit of a pull request against it.

- The header is `type(scope): subject`, at most 72 characters. The subject
  starts with a lower-case imperative verb and has no full stop.
- The types are `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`,
  `ci` and `chore`. `!` before the colon marks a breaking change.
- The scope is the bare name of the package's folder. A commit that spans
  packages has none.
- The body is plain sentences on what the commit adds and why, wrapped
  at 72.

```text
fix(messaging): keep the sender's name when the address is quoted

A sender written as "Name" <address> lost its name on the way to the
email adapter. The name is now read before the address is unquoted.
```

## Dependencies

`pnpm-workspace.yaml` holds the rules below; its comments say only why one
line differs from them.

- **One place for a version.** Every version is in the catalog and a
  workspace names it `catalog:`. `catalogMode: strict` makes `pnpm add`
  take the catalog's version. A plugin's peer ranges are in the `peers`
  catalog, each written once.
- **Ranges.** A caret range by default. Exact where a bump must be read
  before it is taken: a 0.x package, a prerelease, the formatter and the
  linters (a bump changes what the tree is held to), a library Payload
  also depends on (at Payload's version, so the workspace has one copy),
  and a library two workspaces share.
- **Payload and Better Auth.** Payload and its packages are pinned to one
  prerelease build: a beta, or an `internal` build of `main` when one
  carries a fix needed before the next beta. Better Auth and its Payload
  adapter are pinned exactly and move together.
- **A new release waits a day** (`minimumReleaseAge`), since most
  compromised releases are pulled within hours. The setting is strict: a
  range no aged version satisfies fails the install. Payload and its
  plugins are exempt by name, pinned exactly and read before they are
  taken, so a release a plugin needs can be taken the day it ships. Any
  other package that must move on release day is exempted at an exact
  version; pnpm drops the exemption once the lockfile no longer resolves
  it.
- **Trust.** A version published with weaker trust evidence than an
  earlier one (it had provenance and now has none) is refused while it is
  under thirty days old (`trustPolicy`). An exemption is pinned to an exact
  version and pruned in the same way.
- **Install scripts** run only for the packages under `permissions`; the
  agent skills a package ships are declined.

## Releasing

A release is the maintainer's to cut. The repository has one version,
carried by the root manifest and every package.

1. Run `pnpm release 0.3.0`. The script refuses a working tree with
   changes and a version that is not greater than the current one. It sets
   the version, commits `chore(release): v0.3.0` and tags the commit
   `v0.3.0`. It pushes nothing.
2. Push the commit and the tag: `git push origin main v0.3.0`. The pushed
   tag starts the `release` workflow. It runs every tier of the test
   workflow on the tag, then builds and packs every package, lists what
   each tarball holds and keeps the tarballs with the run, stages on npm
   every package that npm already holds, and creates the GitHub release as
   a draft with generated notes. It then builds the documentation site at
   that tag and publishes it to GitHub Pages; the `docs` workflow publishes
   a tag's guides again by hand.
3. Approve the staged packages on npmjs.com ("Staged Packages"), or one at
   a time with `npm stage approve <stage-id>`. Either asks for your second
   factor. Until then no package of the release can be installed from npm.
4. Publish the draft release on GitHub.

The workflow stages on npm and never publishes, and it stages only where
the repository's variable `NPM_PUBLISH` is `true`: without it the run is a
dry run that names what it would stage. Its release job runs in the
`release` environment, which admits only `v*` tags, so a branch's own copy
of the workflow cannot reach npm. The `github-pages` environment must
admit `v*` tags too, or the release's guides are not published. To run a
release again, start the workflow by hand on the tag, from the Actions tab
("Use workflow from" the tag) or with
`gh workflow run release.yml --ref v0.3.0`. A run on a branch releases
nothing.

Each package names `release.yml` of this repository and the `release`
environment as its trusted publisher on npmjs.com, allowed to stage only,
and no token is stored. A package that is not on npm yet cannot name one,
so the workflow stages nothing for it and says so. A maintainer publishes
its first version by hand, from the tarball the run kept
(`npm publish <tarball> --access public`), and names the publisher on the
package's page when the next release is due: npm wants a new publisher's
first publish within two days. A version published by hand carries no
provenance statement: npm makes one only for a version that a workflow
publishes from a public repository.

If a run fails after staging some packages, reject those
(`npm stage reject <stage-id>`) before running it again: npm refuses a
version that is already staged. A published version is never replaced:
npm refuses the same version twice, so a mistake is corrected by the next
version.

## AI tools

The AI policy at <https://github.com/pravahaone/.github> applies to every
contribution.

## Security

Do not report a vulnerability in an issue. The security policy at
<https://github.com/pravahaone/.github> says how.
