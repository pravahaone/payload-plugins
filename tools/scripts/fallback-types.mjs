#!/usr/bin/env node
// A module's untyped fallbacks (`src/types.fallback.ts`) are its dev config's generated types, transformed: the documents,
// globals and blocks the module reads, comments dropped, ids widened to
// `number | string` since a site chooses its id type, relation values
// widened the same, rich text on `@payloadcms/richtext-lexical`'s types, a
// date's zone companion widened to `string`, since a site lists its zones,
// an upload's saved transforms to a plain record, which no module reads,
// hash-suffixed duplicate block interfaces folded into one per block, and
// the site's auth collection reduced to what the module reads of it. This
// script is the transformation, shared by every module, so the file is
// regenerated rather than edited by hand; each module says what it reads
// in `scripts/fallback-types.config.mjs`, and `--check` fails when the file
// has drifted from the generated types, which `check:types:fallback`
// runs. The generated types are regenerated first, every time: the file
// is not committed, and one left from an earlier run is stale the moment
// a collection changes, so the check compares against the config, never
// against whatever file happens to be there.
//
// The config exports:
//   order        the declarations to carry, in the order the file lists them
//   related      the declaration names a relation may point at, whose ids widen
//   fold         block names whose hash-suffixed duplicates fold into one
//   pick         { Name: [field, …] }: keep only these top-level fields of a
//                declaration, for a site collection the module reads a corner of
//   header       what precedes the declarations (the imports, the shared aliases)
//   transform    (name, text) => text, run before the shared transformation
//   finish       (body) => body, run after every declaration is suffixed
//
// Usage (from the package): node ../../tools/scripts/fallback-types.mjs
//        writes src/types.fallback.ts; `--check` exits 1 when it is stale.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const PKG = resolve(process.cwd())
const GENERATED = join(PKG, 'dev/payload-types.ts')
const OUT = join(PKG, 'src/types.fallback.ts')
const CONFIG = join(PKG, 'scripts/fallback-types.config.mjs')

if (!existsSync(CONFIG)) {
  console.error(`fallback-types: no ${CONFIG}; run from a package that has one`)
  process.exit(1)
}
const config = (await import(pathToFileURL(CONFIG).href)).default
const {
  fold = [],
  finish = (body) => body,
  header,
  order,
  pick = {},
  related,
  transform: own = (_name, text) => text,
} = config

/** Every `export interface`/`export type` declaration of the generated file, by name. */
const getDeclarations = (source) => {
  const lines = source.split('\n')
  const declarations = new Map()
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^export (interface|type) (\w+)/)
    if (!match) continue
    let end = i
    if (match[1] === 'interface') while (lines[end] !== '}') end += 1
    else while (!lines[end].trimEnd().endsWith(';')) end += 1
    declarations.set(match[2], lines.slice(i, end + 1).join('\n'))
    i = end
  }
  return declarations
}

/**
 * An interface reduced to the fields named (and its id): the members at the
 * first indentation level, each from its `name` line to the line before the
 * next member's.
 */
const pickFields = (text, fields) => {
  const lines = text.split('\n')
  const kept = [lines[0]]
  let keep = false
  for (const line of lines.slice(1, -1)) {
    const member = line.match(/^  (\w+)\??:/)
    if (member) keep = member[1] === 'id' || fields.includes(member[1])
    if (keep) kept.push(line)
  }
  kept.push(lines[lines.length - 1])
  return kept.join('\n')
}

const kind = (text) =>
  text.startsWith('export interface') ? 'interface' : 'type'

const transform = (name, text) => {
  let out = own(name, text)
  if (name in pick) out = pickFields(out, pick[name])
  out = out
    .replace(/\n\s*\/\*\*[\s\S]*?\*\//g, '')
    .replace(/\n\s*\/\*\*[\s\S]*?\*\//g, '')
    .replace(/^  id: string;\n/m, '  id: number | string;\n')
    .replace(
      new RegExp(`\\(string \\| null\\) \\| (${related})\\b`, 'g'),
      '(number | string | null) | $1',
    )
    .replace(
      new RegExp(`\\bstring \\| (${related})\\b`, 'g'),
      'number | string | $1',
    )
    .replace(/LexicalRichText<LexicalNodes_\w+>/g, 'RichText')
    .replace(/\bSupportedTimezones\b/g, 'string')
    .replace(/\bUploadTransforms\b/g, 'Record<string, unknown> | null')
  if (fold.length > 0)
    out = out.replace(
      new RegExp(`\\b(${fold.join('|')})_[0-9A-F]{8}\\b`, 'g'),
      '$1',
    )
  return out.replace(
    `export ${kind(text)} ${name}`,
    `export ${kind(text)} ${name}Untyped`,
  )
}

const generate = () => {
  const declarations = getDeclarations(readFileSync(GENERATED, 'utf8'))
  let body = order
    .map((name) => {
      const text = declarations.get(name)
      if (!text) throw new Error(`dev/payload-types.ts declares no ${name}`)
      return transform(name, text)
    })
    .join('\n')
  for (const name of order)
    body = body.replace(
      new RegExp(`\\b${name}\\b(?!Untyped)`, 'g'),
      `${name}Untyped`,
    )
  return `${header}${finish(body)}\n`
}

// Formatted through oxfmt's stdin as the package's file, never through a
// temporary file under `src/`: a build of the same package may be compiling
// that directory at the same moment.
const formatted = (source) =>
  execFileSync(
    'pnpm',
    ['exec', 'oxfmt', `--stdin-filepath=${relative(PKG, OUT)}`],
    {
      cwd: PKG,
      encoding: 'utf8',
      input: source,
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  )

execFileSync('pnpm', ['run', 'generate:types'], { cwd: PKG, stdio: 'inherit' })

if (process.argv.includes('--check')) {
  const fresh = formatted(generate())
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
  if (fresh !== current) {
    console.error(
      'check-fallback-types: src/types.fallback.ts does not match dev/payload-types.ts; run `pnpm generate:fallback`',
    )
    process.exitCode = 1
  } else
    console.log(
      'check-fallback-types: src/types.fallback.ts matches the generated types',
    )
} else {
  writeFileSync(OUT, formatted(generate()))
  console.log('fallback-types: src/types.fallback.ts written')
}
