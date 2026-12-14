// Moves the workspace onto what a release does not take yet, for the
// scheduled `upstream` workflow: it rewrites `pnpm-workspace.yaml` in the
// runner's checkout and is never committed.
//
//   canary  Every entry of the `payload` catalog to Payload's newest canary
//           that is at least `minimumReleaseAge` old, so its new
//           dependencies pass the same rule, and the `peers` catalog's
//           Payload ranges, which stop below `canary` for sites, opened to
//           it.
//   latest  `pnpm update --latest` of everything but what Payload pins
//           (croner, graphql, sharp through transformer-sharp), Payload
//           itself, TypeScript (a release candidate already, and the 6.0
//           some tools read) and the patched alt-text plugin; then vitest
//           to its prerelease line where that is newer than its release.
//
// Usage: node tools/scripts/upstream.mjs canary|latest

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The repository it runs in: the plugins' own, or the platform that mounts
// them, from its own root.
const ROOT = process.cwd()
const FILE = join(ROOT, 'pnpm-workspace.yaml')

/** Not updated: what Payload pins or peers, what a patch is keyed to, TypeScript and vitest. */
const HELD = [
  'payload',
  '@payloadcms/*',
  'croner',
  'graphql',
  'sharp',
  '@jhb.software/payload-alt-text-plugin',
  'vitest',
  'typescript',
  'typescript-6',
]

/** The prerelease line watched per catalog entry, as package and dist-tag. */
const PRERELEASES = {
  vitest: { name: 'vitest', tag: 'beta' },
}

const leg = process.argv[2]
if (leg !== 'canary' && leg !== 'latest') {
  console.error('usage: node tools/scripts/upstream.mjs canary|latest')
  process.exit(1)
}

const view = (name) =>
  JSON.parse(
    execFileSync('npm', ['view', name, 'time', 'dist-tags', '--json'], {
      encoding: 'utf8',
    }),
  )

let lines = readFileSync(FILE, 'utf8').split('\n')
const ageMinutes = Number(
  /^minimumReleaseAge: (\d+)$/m.exec(lines.join('\n'))?.[1] ?? 0,
)
const oldEnough = (time) =>
  Date.now() - new Date(time).getTime() >= ageMinutes * 60_000

/** The entries of one catalog: `catalog` or a name under `catalogs`. */
const entries = (catalog) => {
  const header = catalog === 'catalog' ? 'catalog:' : `  ${catalog}:`
  let start = lines.indexOf(header)
  if (catalog !== 'catalog') {
    const named = lines.indexOf('catalogs:')
    start = lines.findIndex((line, i) => i > named && line === header)
  }
  if (start < 0) throw new Error(`${FILE}: no catalog ${catalog}`)
  const indent = header.length - header.trimStart().length
  const found = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    if (line.length - line.trimStart().length <= indent) break
    const match = /^(\s+)('[^']+'|[^':\s]+): (.+)$/.exec(line)
    if (match) {
      found.push({
        index: i,
        key: match[2].replaceAll("'", ''),
        prefix: `${match[1]}${match[2]}: `,
        value: match[3].replaceAll("'", ''),
      })
    }
  }
  return found
}

const set = (entry, value) => {
  lines[entry.index] =
    `${entry.prefix}${/[\s|<>=]/.test(value) ? `'${value}'` : value}`
  console.log(`${entry.key}: ${entry.value} -> ${value}`)
}

if (leg === 'canary') {
  const payload = entries('payload')
  const pinned = payload.find((entry) => entry.key === 'payload')?.value
  const major = pinned?.split('.')[0]
  const { time } = view('payload')
  const canary = Object.keys(time)
    .filter(
      (version) =>
        version.startsWith(`${major}.`) &&
        /-canary\.\d+$/.test(version) &&
        oldEnough(time[version]),
    )
    .sort((a, b) => new Date(time[a]) - new Date(time[b]))
    .at(-1)
  if (!canary) throw new Error(`no ${major}.x canary is old enough yet`)
  // Payload releases its packages together; one missing the version would
  // install a second Payload.
  for (const entry of payload) {
    if (entry.key !== 'payload' && !(canary in view(entry.key).time)) {
      throw new Error(`${entry.key} has no ${canary}`)
    }
    set(entry, canary)
  }
  for (const entry of entries('peers')) {
    const opened = entry.value.replace(
      / <\d+\.0\.0-canary \|\| >=\d+\.0\.0-rc\.0 </,
      ' <',
    )
    if (opened !== entry.value) set(entry, opened)
  }
}

if (leg === 'latest') {
  writeFileSync(FILE, lines.join('\n'))
  execFileSync(
    'pnpm',
    [
      'update',
      '--recursive',
      '--latest',
      '--lockfile-only',
      ...HELD.map((name) => `!${name}`),
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
  lines = readFileSync(FILE, 'utf8').split('\n')
  for (const entry of entries('catalog')) {
    const line = PRERELEASES[entry.key]
    if (!line) continue
    const { 'dist-tags': tags, time } = view(line.name)
    const next = tags[line.tag]
    if (!next || !oldEnough(time[next])) continue
    if (new Date(time[next]) <= new Date(time[tags.latest])) continue
    set(entry, next)
  }
}

writeFileSync(FILE, lines.join('\n'))
