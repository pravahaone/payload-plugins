#!/usr/bin/env node
// Cuts a release. The repository has one version: this sets it in the root
// manifest and in every package, commits `chore(release): v<version>` and
// tags the commit `v<version>`. Nothing is pushed.
//
// It refuses a working tree with changes and a version that is not greater
// than the current one.
//
// Usage: node tools/scripts/release.mjs <version>   (`pnpm release <version>`)

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const VERSION = /^( {2}"version": ")([^"]*)(")/m

// shortcut: plain x.y.z only; add pre-release ordering when one is cut.
const parts = (version) =>
  /^\d+\.\d+\.\d+$/.test(version) ? version.split('.').map(Number) : undefined

const isGreater = (next, current) => {
  const [a, b] = [parts(next), parts(current)]
  if (!a || !b) return false
  const at = a.findIndex((part, index) => part !== b[index])
  return at >= 0 && a[at] > b[at]
}

assert(isGreater('0.2.0', '0.1.0'))
assert(isGreater('0.10.0', '0.9.9'))
assert(isGreater('1.0.0', '0.99.99'))
assert(!isGreater('0.1.0', '0.1.0'))
assert(!isGreater('0.1.9', '0.2.0'))
assert(!isGreater('0.2', '0.1.0'))
assert(!isGreater('v0.2.0', '0.1.0'))
assert(!isGreater('0.2.0-beta.1', '0.1.0'))

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const fail = (message) => {
  console.error(`release: ${message}`)
  process.exit(1)
}

const version = process.argv[2]
const tag = `v${version}`
const current = readFileSync('package.json', 'utf8').match(VERSION)?.[2]
if (!version) fail('name the version: pnpm release <version>')
if (git('status', '--porcelain')) fail('the working tree has changes')
if (!isGreater(version, current))
  fail(`${version} is not an x.y.z version greater than ${current}`)
if (git('tag', '--list', tag)) fail(`the tag ${tag} exists`)

const manifests = git('ls-files', 'package.json', '*/package.json')
  .split('\n')
  .filter((path) => {
    const text = readFileSync(path, 'utf8')
    if (!VERSION.test(text)) return false
    writeFileSync(path, text.replace(VERSION, `$1${version}$3`))
    return true
  })
git('add', '--', ...manifests)
git('commit', '--quiet', '--message', `chore(release): ${tag}`)
git('tag', '--annotate', tag, '--message', tag)
console.log(
  `release: ${tag} is committed and tagged in ${manifests.length} manifests. Nothing is pushed.`,
)
