// A plugin's README says what its options are: its table whose first
// column is `Option` names every key of what its `definePlugin<Options>` in
// `src/plugin.ts` takes, and nothing that is not one. A key the type
// requires has a row with a cell that begins "Required" or is `required`
// (the default column); an optional key's row has none. The prose is the author's; the
// set of names and which are required is the type's. A row may name a
// key's part (`bank.profiles`, `overrides.*`), which counts for its key,
// and a key of a union of shapes is required only where every shape
// requires it.
//
// Usage: node tools/scripts/check-option-tables.mjs   (exit 1 on findings)

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
// TypeScript 6.0's compiler API. 7.1.2 exports none as `typescript`: it
// ships its interface under `typescript/sync` and `typescript/ast`, and this
// script has not moved to it.
import ts from 'typescript-6'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** Each plugin's main file, whose `definePlugin<Options>` names what it takes. */
const plugins = readdirSync(join(ROOT, 'packages')).flatMap((dir) => {
  const file = join(ROOT, 'packages', dir, 'src/plugin.ts')
  if (!existsSync(file)) return []
  const name = /definePlugin<(\w+)/.exec(readFileSync(file, 'utf8'))?.[1]
  return name ? [{ dir, file, name }] : []
})

const program = ts.createProgram(
  plugins.map(({ file }) => file),
  {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
  },
)
const checker = program.getTypeChecker()

/** The type's keys, each with whether every shape of it requires the key. */
const getKeys = (file, name) => {
  let argument
  const visit = (node) => {
    if (
      !argument &&
      ts.isCallExpression(node) &&
      node.expression.getText() === 'definePlugin'
    )
      argument = node.typeArguments?.[0]
    ts.forEachChild(node, visit)
  }
  visit(program.getSourceFile(file))
  if (!argument) throw new Error(`${file}: no definePlugin<${name}>`)
  const type = checker.getNonNullableType(checker.getTypeFromTypeNode(argument))
  const shapes = type.isUnion() ? type.types : [type]
  const keys = new Map()
  for (const shape of shapes) {
    for (const key of checker.getPropertiesOfType(shape)) {
      const required = !(key.flags & ts.SymbolFlags.Optional)
      keys.set(key.name, (keys.get(key.name) ?? true) && required)
    }
  }
  for (const [key] of keys) {
    if (shapes.some((shape) => !shape.getProperty(key))) keys.set(key, false)
  }
  return keys
}

/** The options table's rows: each key it names, and whether it says "Required". */
const getRows = (page) => {
  const lines = readFileSync(page, 'utf8').split('\n')
  const start = lines.findIndex((line) => /^\|\s*Option\s*\|/.test(line))
  if (start < 0) return null
  const rows = new Map()
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break
    const [first = '', ...rest] = line.split(/(?<!\\)\|/).slice(1, -1)
    const named = /`([\w.<>*]+)`/.exec(first)?.[1]
    if (!named) continue
    const key = named.split('.')[0]
    const whole = named === key
    const says = rest.some((cell) => /^\s*(Required\b|required\s*$)/.test(cell))
    rows.set(key, {
      required: (rows.get(key)?.required ?? false) || (whole && says),
      whole: (rows.get(key)?.whole ?? false) || whole,
    })
  }
  return rows
}

const findings = []
const tables = plugins.map((plugin) => ({
  ...plugin,
  label: `packages/${plugin.dir}/README.md`,
}))
for (const { file, label, name } of tables) {
  const keys = getKeys(file, name)
  const rows = getRows(join(ROOT, label))
  if (!rows) {
    findings.push(`${label}: no options table for ${name}`)
    continue
  }
  for (const [key, required] of keys) {
    const row = rows.get(key)
    if (!row) findings.push(`${label}: \`${key}\` of ${name} is not in it`)
    else if (row.whole && required && !row.required)
      findings.push(
        `${label}: \`${key}\` is required and its row does not say so`,
      )
    else if (row.whole && !required && row.required)
      findings.push(
        `${label}: \`${key}\` is optional and its row says it is required`,
      )
  }
  for (const key of rows.keys()) {
    if (!keys.has(key))
      findings.push(`${label}: \`${key}\` is no key of ${name}`)
  }
}

for (const finding of findings) console.error(finding)
console.log(
  `check-option-tables: ${tables.length} tables of ${plugins.length} plugins, ${findings.length} finding(s)`,
)
if (findings.length > 0) process.exit(1)
