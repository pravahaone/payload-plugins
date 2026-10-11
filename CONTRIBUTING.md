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
pnpm check:types
pnpm lint
pnpm format:check
pnpm test:unit
```

`pnpm format` fixes what the format check reports.
`.github/workflows/test.yml` runs all four on every pull request.

Keep a pull request to one change, and say in its description what you ran.

## Adding a language

The plugins ship English and Spanish. To add a language to a plugin, add
its file beside the English one and register it where the English one is:

- **Pages:** `messages/<code>.json`, and its line in `MESSAGES` in
  `src/messages.ts`.
- **Mail and text messages:** `messages/email/<code>.json` or
  `messages/sms/<code>.json`, imported and added to `MESSAGES` in the
  loader that imports `en.json` from that folder (`src/email/messages.ts`,
  `src/sms/messages.ts`; the payment plugin's is
  `src/email/report-not-found.tsx`).
- **Admin panel:** `src/translations/languages/<code>.ts`, shaped as
  `es.ts`, under the code Payload gives the language, imported and added
  to `translations` in `src/translations/index.ts`.

Nothing else names a language. `node tools/scripts/check-locales.mjs` in
the platform holds every language present to the English file: the same
keys, the same placeholders, messages that compile, and no copy of
English.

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

## Releasing

A release is the maintainer's to cut. The repository has one version,
carried by the root manifest and every package.

1. Run `pnpm release 0.3.0`. The script refuses a working tree with
   changes and a version that is not greater than the current one. It sets
   the version, commits `chore(release): v0.3.0` and tags the commit
   `v0.3.0`. It pushes nothing.
2. Push the commit and the tag: `git push origin main v0.3.0`.
3. Run the `release` workflow with the tag, from the Actions tab or with
   `gh workflow run release.yml -f tag=v0.3.0`. It checks the tag out, runs
   the checks, builds, and creates the GitHub release with generated notes.

Publishing to npm is off. The workflow's `publish` input is unticked by
default and stays so until the maintainer turns it on; it then needs a
repository secret named `NPM_TOKEN`, and publishes every package that is
not marked `private`.

## AI tools

The AI policy at <https://github.com/pravahaone/.github> applies to every
contribution.

## Security

Do not report a vulnerability in an issue. The security policy at
<https://github.com/pravahaone/.github> says how.
