// oxfmt's check over the files git tracks. `oxfmt --check` alone walks
// the working tree, so a checkout's untracked files (a test run's mail
// sink, a local archive) would fail it. The config's `ignorePatterns`
// still apply to the files named here: what is vendored or generated
// (migrations, the copies locked by hash) stays as its source
// wrote it, and a file oxfmt has no parser for is skipped.
//
// Usage: node tools/scripts/check-format.mjs   (exit 1 on findings;
// `pnpm format` fixes them)

import { execFileSync, spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OXFMT = join(ROOT, 'node_modules/.bin/oxfmt')
// Paths per run, well under any platform's argument limit.
const AT_ONCE = 1000
const SYMLINK = '120000'

// Each entry is `<mode> <object> <stage>\t<path>`. A link is left out:
// a formatter refuses one named outright, and what it points at is tracked,
// and checked, under its own path.
const tracked = execFileSync('git', ['ls-files', '--stage', '-z'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\0')
  .filter(Boolean)
  .map((entry) => entry.split('\t'))
  .filter(([meta]) => !meta.startsWith(SYMLINK))
  .map(([, path]) => path)

let failed = false
for (let from = 0; from < tracked.length; from += AT_ONCE) {
  const { status } = spawnSync(
    OXFMT,
    [
      '--check',
      // A batch whose every file is ignored is no finding.
      '--no-error-on-unmatched-pattern',
      ...tracked.slice(from, from + AT_ONCE),
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
  if (status !== 0) failed = true
}

if (failed) {
  console.error('check-format: run `pnpm format` and commit what it changes')
  process.exit(1)
}
