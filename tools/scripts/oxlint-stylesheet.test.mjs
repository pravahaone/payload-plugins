import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const UI_STYLESHEET = 'packages/ui/src/styles/globals.css'
const config = path.resolve(import.meta.dirname, '../oxlint-config/classes.ts')

// The platform around this config, if it is mounted in one.
const platformOf = (dir) =>
  existsSync(path.join(dir, UI_STYLESHEET))
    ? dir
    : path.dirname(dir) === dir
      ? undefined
      : platformOf(path.dirname(dir))

// A site that mounts the platform in a folder of its own lints its own
// packages, whose folders have no UI stylesheet above them.
test(
  'reads classes against the UI stylesheet when linting from outside the platform',
  {
    skip: !platformOf(path.dirname(config)) && 'no platform around the plugins',
  },
  () => {
    const site = mkdtempSync(path.join(tmpdir(), 'site-'))
    const entry = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { classSettings } = await import(${JSON.stringify(config)});` +
          ` console.log(classSettings['better-tailwindcss'].entryPoint)`,
      ],
      { cwd: site, encoding: 'utf8' },
    ).trim()
    assert.ok(existsSync(entry), `no stylesheet at ${entry}`)
  },
)
