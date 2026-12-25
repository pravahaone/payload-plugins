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

Keep a pull request to one piece of work (see
[Commit messages](#commit-messages)), and say in its description what you
ran.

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

Nothing else names a language. Every language present keeps to the English
file: the same keys, the same placeholders, messages that compile, and no
copy of English.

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

A comment does not carry history (an issue number, a date, a path into a
`docs` folder), and in a file of 50 lines or more the comment lines are at
most 30 % of its non-blank lines. `options.ts` and `types.ts` are
not counted: each of their properties carries a doc comment.

Write comments, test titles and docs with plain punctuation: commas, colons
and full stops.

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
9. Name a global that is a region of the page after the region: `header`,
   `footer`. Name a global that only holds values for other parts to read
   after what the values describe: `site-identity`.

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

Every file and directory a package ships is kebab-case.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), as
Payload writes them. `commitlint.config.ts` has the rules and CI checks
every commit of a pull request against it.

- The header is `type(scope): subject`, at most 72 characters. The subject
  starts with a lower-case imperative verb and has no full stop.
- The types are `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`,
  `ci` and `chore`. `!` before the colon marks a breaking change.
- The scope is the bare name of the package's folder. Give one whenever
  the commit is one package's. A commit that spans packages has none.
- The subject says what a site or its people can do, or what now happens,
  in plain words. The name of an option or variable goes in the body.
- The body is two to five plain lines on what was decided and why, wrapped
  at 72. It does not list files, steps or what was tested. A commit that
  joins small changes of one package lists them, one line each.
- A breaking change says what a site must do in a `BREAKING CHANGE:`
  footer.
- A message has no `@` before a name (an npm scope included), no `#`
  before a number and no address at `github.com`, because GitHub notifies
  people or adds links for each of them, in every fork.

```text
fix(messaging): keep the sender's name when the address is quoted

A sender written as "Name" <address> lost its name on the way to the
email adapter. The name is now read before the address is unquoted.
```

A commit is one logical change.

- Do not weave unrelated things into one commit. A feature and a bug you
  fixed on the way are two commits, and usually two pull requests. A
  reader should be able to say in one sentence what a commit is for.
- A pull request is one piece of work: a feature, a fix, a rename. It may
  hold several commits when the piece has several logical steps, for
  example a refactor that prepares a feature, and then the feature.
- A pull request does not hold the trail of how you got there. Commit as
  often as you like on your branch. Before you open the pull request,
  squash "wip", "fix typo" and "address review" commits into the commit
  they belong to, and rebase on `main`.
- Do not split one piece into many small commits or many small pull
  requests either. A commit that cannot be understood without the next
  one belongs to it.
- Write the message of a squashed commit new and in full, for the whole
  change, as if it had been made in one go. Do not keep the first
  commit's subject, list the steps, or tell the order the work went in.
- A change that completes or corrects a commit that is not released yet
  goes into that commit, and no commit takes back an earlier one. Small
  fixes to one package may share a commit when one header names them.
- What belongs together lands together: a test with the code it tests; a
  generated file (types, import map, registry) with the change that makes
  it stale; the lockfile with the dependency change. Docs that describe a
  change are in that change's commit.
- The last commit of a pull request passes the install, the type check,
  lint, the format check and the unit tests. Keep each commit before it
  passing too where you can.
- A pull request is rebased on `main` before it is merged, and is merged
  with a merge commit. So `main` reads as one merge for each pull
  request, with that pull request's commits beneath it.
- Do not merge `main` into your branch, and leave no `fixup!`, `squash!`
  or `amend!` commit in it: rebase, and squash them first.

This is a semi-linear history: see "Merge commit with semi-linear
history" in GitLab's
[merge methods](https://docs.gitlab.com/user/project/merge_requests/methods/).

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
- **This repository's own packages.** A package names another at
  `workspace:*`, which a release publishes as that exact version: a plugin
  under `peerDependencies`, with a `devDependencies` entry for its own
  tests, and `@pravahaone/shared` under `dependencies`.
  `tools/scripts/sibling-plugins.test.mjs` holds the range of every
  package and the place of a plugin. No test holds the place of
  `@pravahaone/shared`.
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

### When Better Auth moves

Each place below shapes what a Better Auth route takes or answers, or
runs on one. After a bump of Better Auth or its adapter, run the test
named with each place. A place with no test is tried by hand. A new
place is added here, with its test. Files are in
`packages/profile/src/auth/` and tests in `packages/profile/test/`,
unless a line gives another folder.

Options in `better-auth.config.ts`:

- `hooks.before` (`magic-link-guard.ts`), `/sign-up/email`: refuses a
  sign-up with no terms tick. `int/two-step.int.test.ts`, "by password
  is refused without the terms tick, for a new address and a taken one
  alike".
- `hooks.before`, `/sign-in/magic-link`: answers an unknown address with
  no tick as sent, and mails no link. `int/link-sign-up.int.test.ts`,
  "mails an unknown address only when the request carries the terms
  tick".
- `hooks.before`, the routes of `HELD_ADDRESS_ROUTES`: mails an address
  a closed or another account holds, and leaves the answer alone.
  `closed-account-notice.test.ts`, "writes from sign-up, sign-in, the
  emailed link and code, each reset and a resent verification".
- `hooks.after` (`linked-account-address.ts`), `/account-info`: answers
  the address the provider gave the link as `user.email`.
  `int/merge-provider-links.int.test.ts`, "is the one its provider gave,
  for each of two links".
- `mapProfileToUser` of Google and Apple
  (`map-verified-email-to-claim-primary.ts`): answers the account's
  primary address for a verified address that is another address of the
  account, so that the sign-in finds the account.
  `int/merge-provider-links.int.test.ts`, "signs in to that account, and
  no account is made".
- `onAPIError.errorURL`: sends an error redirect to our `/auth/error`
  page. `int/two-step.int.test.ts`, "is refused in the language of the
  page that asked: a link's error page, and a code's sentence".
- `emailAndPassword.customSyntheticUser` (`synthetic-user.ts`): shapes
  the made-up user a sign-up with a taken address is answered with.
  `int/same-answer.int.test.ts`, "answers a sign-up with a known address
  as it answers a new one".
- `emailAndPassword.minPasswordLength`: refuses a short password.
  `int/profile.int.test.ts`, "is refused when short or common on
  sign-up, and an older hash is replaced at sign-in".
- `emailAndPassword.onPasswordReset`: forgets the browsers remembered
  for the second step. `int/two-step.int.test.ts`, "are forgotten by a
  password reset and by signing out everywhere".
- `emailVerification.beforeEmailVerification` and
  `afterEmailVerification`: queue the welcome mail at the first
  confirmation. `int/welcome-mail.int.test.ts`, "welcomes a member who
  joined with a password once the address is confirmed, and only once".
- `rateLimit.customRules`: each path's own limit.
  `int/sign-in-limit.int.test.ts`, "counts each sign-in once, refuses
  past max and starts again after a quiet window".
- `disabledPaths`: closes the routes of a sign-in way that is off.
  `int/sign-in-passkey-off.int.test.ts`, "keeps the passkey table, and
  closes the routes that add a passkey or sign in with one".
- `account.accountLinking`: lets a member connect a provider under
  another address, and trusts no provider's unverified address. No test.
- `twoFactor.allowPasswordless`: lets an account with no password turn
  two-step on. `int/two-step.int.test.ts`, "by emailed link makes an
  account once the tick was sent, and it can add a passkey, an app and
  Google".
- `twoFactor.otpOptions.sendOTP`: marks a code that could not be mailed,
  which `second-step.ts` then answers as not sent.
  `int/two-step.int.test.ts`, "is answered as not sent when the mail
  provider refuses it".
- `userVerification` of the passkey plugin: asks the device to verify
  the person. `passkey-verification.test.ts`, "requires user
  verification when it is registered and when it signs in", reads the
  option and runs no route.
- `emailOTP.disableSignUp`: an emailed code makes no account. No test.
- `signUpCaptcha`, `/sign-up/email`, `/sign-in/magic-link` with the tick
  and `/which-address`: refuses a request with no valid token.
  `sign-up-captcha.test.ts`, "asks a token of the email sign-up and of a
  link that carries the terms tick".
- `signUpCaptcha`, a link or code that only signs in: passes with no
  token, and checks one that is sent. `sign-up-captcha.test.ts`, "lets a
  link that only signs in by".
- `user.validateUserInfo` (`../account/email-claim.ts`): refuses an
  address another account holds. `closed-account-notice.test.ts`, "is
  refused as before, and its address is told how to come back", and
  `int/profile.int.test.ts`, "is recorded only when the provider says it
  is verified".
- `user.additionalFields` (`../lib/additional-fields.ts`): the fields of
  ours a route takes and answers. `int/provider-join.int.test.ts`, "says
  what the finish step shows, to that session alone".

Plugins of ours:

- `avatar-sources.ts`, after `/get-session`: answers no picture from a
  source that is off. `int/profile.int.test.ts`, "names in the session
  only a picture whose source the site turned on".
- `avatar-sources.ts`, before `/update-user`: refuses an uploaded
  picture while uploads are off. `int/profile.int.test.ts`, "refuses a
  new uploaded picture where the site shows none, and no other change".
- `enrollment-guard.ts`, before `/two-factor/enable` and the two routes
  that register a passkey: refuses an account with an unconfirmed
  address. `enrollment-guard.test.ts`, "refuses an unverified address,
  whatever else it has".
- `joining.ts`, `/join/discard`: deletes an unfinished account.
  `int/provider-join.int.test.ts`, "is discarded by its owner, and its
  address is free again".
- `joining.ts`, `/join/finish`: takes the terms tick and finishes the
  account. `int/provider-join.int.test.ts`, "is finished by accepting
  the terms, and is welcomed then".
- `joining.ts`, after `/callback/:id` and `/magic-link/verify`: sends an
  unfinished account to the finish step.
  `int/provider-join.int.test.ts`, "is sent to the finish step by a
  press in a browser, wherever the press asked to go".
- `joining.ts`, before `/sign-up/email`: deletes the unfinished account
  that holds the address. `int/provider-join.int.test.ts`, "is replaced
  by a sign-up with a password for its address".
- `joining.ts`, before `/link-social`: deletes the unfinished account
  that holds the identity. `int/provider-join.int.test.ts`, "gives its
  provider to the account its owner signs in to and connects it from".
- `joining.ts`, before every route not in `OPEN_TO_UNFINISHED`: refuses
  an unfinished account. `int/provider-join.int.test.ts`, "is refused
  every auth endpoint that acts on the account".
- `mail-turn.ts`, before the three routes that mail a code: answers as
  sent and mails no new code within a minute.
  `int/mail-turn.int.test.ts`, "sends a code once a minute, and the
  first code still signs in".
- `new-device-notice.ts`, after every route that makes a session: sets
  the cookie of a known browser and mails a notice of a new one. No test
  here; the platform's `new-device-notice.e2e.spec.ts`, "a new browser
  is mailed once; the same browser again is not".
- `password-policy.ts`, before the four routes that set a password:
  refuses a common or breached one. `int/profile.int.test.ts`, "is
  refused when short or common on sign-up, and an older hash is replaced
  at sign-in".
- `recent-sign-in.ts`, before `/link-social`, `/passkey/delete-passkey`
  and four two-factor routes: refuses a session older than ten minutes.
  `step-up.test.ts`, "refuses an older sign-in as the library refuses
  its own, and passes a recent one".
- `resolve-error-language.ts`, every refusal: words it in the page's
  language. `int/profile.int.test.ts`, "is worded in the page's
  language, as Payload words its own", and
  `resolve-error-language.test.ts`, "is in the page’s language, with the
  app’s own words first".
- `same-code-answer.ts`, after `/sign-in/email-otp` and `/email-otp/*`:
  answers an expired code as a wrong one. `int/same-answer.int.test.ts`,
  "answers an expired emailed code as it answers a wrong one".
- `same-code-answer.ts`, `onResponse`: answers too many tries with the
  status of a wrong code. `int/same-answer.int.test.ts`, "answers wrong
  emailed codes the same for a known and an unknown address".
- `second-step.ts`, after `/sign-in/email`: turns two-step on where it
  is mandatory. `int/two-step.int.test.ts`, "turns it on for an account
  made before, at its next password sign-in".
- `second-step.ts`, after `/sign-in/email`: adds `twoFactorMethods` to
  the answer. `int/two-step.int.test.ts`, "is offered both, passkey
  first, and its app code signs in".
- `second-step.ts`, after `/passkey/verify-authentication`: turns
  two-step on for the account. No test.
- `second-step.ts`, `/two-factor/methods`: answers the second steps of
  the pending sign-in. `int/two-step.int.test.ts`, "are the passkey
  first, then the app, for an account with both".
- `second-step.ts`, before `/two-factor/disable`: refuses where two-step
  is mandatory. `int/two-step.int.test.ts`, "asks a new account for an
  emailed code at its first password sign-in, and refuses to turn it
  off".
- `second-step.ts`, before `/two-factor/send-otp` and
  `/two-factor/verify-otp`: refuses an account the mailbox alone may not
  open. `int/two-step.int.test.ts`, "cannot be opened with the mailbox
  alone: no emailed code after a reset, and no emailed link".
- `second-step.ts`, after `/two-factor/send-otp`: answers a code that
  was not mailed as not sent. `int/two-step.int.test.ts`, "is answered
  as not sent when the mail provider refuses it".
- `synthetic-user.ts`, after `/sign-up/email`: adds the language and the
  terms stamp to the made-up user. `int/same-answer.int.test.ts`,
  "answers alike where the site has terms and a default zone".
- `two-factor-changes.ts`, before `/two-factor/disable`: asks the
  password and a current code. `int/two-step.int.test.ts`, "is refused
  without a code, and with one it mails every address and forgets
  remembered browsers".
- `two-factor-changes.ts`, before `/two-factor/enable`: asks the same to
  replace the app where two-step is mandatory.
  `int/two-step.int.test.ts`, "takes the password and a current code,
  and leaves one secret: the new one".
- `two-factor-changes.ts`, before `/revoke-sessions`: forgets the
  remembered browsers. `int/two-step.int.test.ts`, "are forgotten by a
  password reset and by signing out everywhere".
- `two-factor-changes.ts`, after `/two-factor/disable`,
  `/two-factor/generate-backup-codes` and `/passkey/delete-passkey`:
  mails the owner. `int/two-step.int.test.ts`, "is mailed when backup
  codes are renewed and when a passkey is removed".
- `two-factor-reset.ts`, `/two-factor/reset`: the reset of a lost app.
  `int/two-step.int.test.ts`, "waits 7 days, then removes the app after
  a fresh password sign-in and turns two-step off".
- `which-address.ts`, `/which-address`: answers the same for every
  address. `int/get-related-people.int.test.ts`, "answers the same for
  every address, and mails only one with an account".

Database hooks, in `database-hooks.ts`:

- Before a session, `block-memorialized-sign-in.ts`: gives a
  memorialized account none. No test here; the platform's
  `identity.e2e.spec.ts`, "⚠️ a MEMORIALIZED account cannot sign in".
- Before a session, `two-factor-sign-in.ts`: refuses the mailbox alone
  for an account with an app. `two-factor-sign-in.test.ts`, "is refused
  where every session is made".
- Before a session, `cancelResetOnSignIn`: ends a reset that waits.
  `int/two-step.int.test.ts`, "is cancelled by a sign-in that passes the
  second step, and by its cancel link".
- Before a session, `reconcile-locale-on-sign-in.ts`: puts a language
  the site dropped back to the default. No test.
- Before a new user: adds the terms stamp, the unfinished mark, the
  name, the language and the zone. `terms-on-sign-up.test.ts`, "are
  stamped by the email sign-up form", and `sign-up-locale.test.ts`, "is
  the page’s, on every way to sign up".
- After a new user, `welcome-mail.ts`: welcomes an account a sign-in
  made. `int/welcome-mail.int.test.ts`, "welcomes a member who joined by
  an emailed link, naming the address and the first open step".
- Before and after a user's update, `welcome-mail.ts`: welcomes an
  account whose address a sign-in confirmed.
  `int/welcome-mail.int.test.ts`, "welcomes a password sign-up that
  first confirms the address by signing in with an emailed link".
- After a provider link is made or changed,
  `enrich-profile-on-account-link.ts`: fills an empty name and picture.
  No test.
- After a provider link is made or changed, `tagLinkedEmailProvider`:
  marks the address's row with the provider.
  `int/private-address.int.test.ts`, "is recorded as private where the
  claim says so, whatever its domain".
- After a provider link is deleted, `untagLinkedEmailProvider`: clears
  the mark. `int/private-address.int.test.ts`, "is no longer recorded as
  private once Apple is disconnected".

Elsewhere:

- `client.ts`, `newAppSetupClient`: adds the app's current code to the
  library's own request to `/two-factor/enable`. No test.
- `client.ts`, `sendLanguage`: sends the page's language with every
  request. No test.
- `plugin.ts`, `syncSecondStepFlagOnPasskeyChange`: turns two-step on
  when a passkey is added. `int/two-step.int.test.ts`, "has two-step on
  from the moment the passkey is added, and still on once its last one
  is removed".
- `../users/hooks/set-name-from-parts.ts`, on the adapter's writes:
  builds the name `/update-user` and a sign-up answer.
  `int/profile.int.test.ts`, "keeps the name a person sets through
  /update-user, and builds it from the parts until then".
- `../users/hooks/assert-name-kept.ts`, on the adapter's writes: refuses
  an update that leaves no name. No test through `/update-user`.

## Releasing

A release is the maintainer's to cut. The repository has one version,
carried by the root manifest and every package. The packed files of a
release are made once: the files that are tested are the files that are
published.

1. Run `pnpm release <version>`. The script refuses a working tree with
   changes and a version that is not greater than the current one. It sets
   the version, commits `chore(release): v<version>` and tags the commit
   `v<version>`. It pushes nothing.
2. Build and pack every package once, at that commit, into a folder
   outside the repository:

   ```shell
   pnpm build --filter='./packages/*'
   pnpm --filter='./packages/*' pack --pack-destination <folder>
   ```

   Test these files, and pack nothing again: a second pack is another
   file, with another integrity.

3. Let the platform take the plugins at this version. Its lockfile is made
   from the packed files, before npm serves them (the platform's
   `CONTRIBUTING.md`, "Releasing"), and its own release is cut and tested
   with them.
4. Check that the repository's variable `NPM_PUBLISH` is not `true`. Then
   sign in with `npm login` and publish each packed file by hand:
   `npm publish <tarball> --access public`. npm asks for your second
   factor. The platform's packages are published after the plugins.
5. Push the commit and the tag: `git push origin main v<version>`. The pushed
   tag starts the `release` workflow. It runs every tier of the test
   workflow on the tag, creates the GitHub release as a draft with
   generated notes, and publishes the documentation site at that tag to
   GitHub Pages. The `docs` workflow publishes a tag's guides again by
   hand.
6. Publish the draft release on GitHub.

The workflow also builds and packs every package, lists what each tarball
holds and keeps the tarballs with the run. It stages them on npm only
where the repository's variable `NPM_PUBLISH` is `true`; without it the run
names what it would stage. The variable must not be `true` for a version
that is published by hand: the workflow would stage a second build of the
same version. The release job runs in the `release` environment, which
admits only `v*` tags, so a branch's own copy of the workflow cannot reach
npm. The `github-pages` environment must admit `v*` tags too, or the
release's guides are not published. To run a release again, start the
workflow by hand on the tag, from the Actions tab ("Use workflow from" the
tag) or with `gh workflow run release.yml --ref v<version>`. A run on a
branch releases nothing.

For a version the workflow stages, each package names `release.yml` of
this repository and the `release` environment as its trusted publisher on
npmjs.com, allowed to stage only, and no token is stored. A maintainer
approves the staged packages on npmjs.com ("Staged Packages"), or one at a
time with `npm stage approve <stage-id>`, with the second factor; until
then none can be installed. If a run fails after staging some packages,
reject those (`npm stage reject <stage-id>`) before running it again: npm
refuses a version that is already staged. A package that is not on npm yet
cannot name a trusted publisher, so its first version is always published
by hand.

A version published by hand carries no provenance statement: npm makes one
only for a version that a workflow publishes from a public repository. A
published version is never replaced: npm refuses the same version twice,
so a mistake is corrected by the next version.

## AI tools

The AI policy at <https://github.com/pravahaone/.github> applies to every
contribution.

## Security

Do not report a vulnerability in an issue. The security policy at
<https://github.com/pravahaone/.github> says how.
