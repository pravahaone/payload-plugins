// The rule of `commitlint.config.ts` that keeps a commit message from
// notifying an account or linking to GitHub. commitlint itself is not
// installed here: CI runs it with `pnpm dlx`.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import config from '../../commitlint.config.ts'

/** Whether the rule accepts a message with this body. */
const accepts = (body) =>
  config.plugins[0].rules['github-reference']({
    raw: `fix: keep the locale when a visitor signs out\n\n${body}\n`,
  })[0]

test('the rule is an error', () => {
  assert.deepEqual(config.rules['github-reference'], [2, 'never'])
})

test('a message names no account and no npm scope with an @', () => {
  assert.equal(accepts('Reported by @octocat.'), false)
  assert.equal(accepts('Bumps `@example/next`.'), false)
  assert.equal(accepts('Mail to name@example.com keeps its sender.'), true)
})

test('a message names no issue or pull request by its number', () => {
  assert.equal(accepts('Closes #12.'), false)
  assert.equal(accepts('The brand color #1a2b3c is kept.'), true)
})

test('a message has no address at github.com', () => {
  assert.equal(accepts('See https://github.com/example/site.'), false)
  assert.equal(accepts('See https://docs.github.com/en/actions.'), true)
})
