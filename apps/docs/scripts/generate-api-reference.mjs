#!/usr/bin/env node
/**
 * The API reference: TypeDoc over every entry point each package exports,
 * one page per entry point, written under `content/docs/reference/api` for
 * the site to serve. Generated before every build and never hand-edited;
 * the output directory is ignored by git.
 */
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = path.resolve(APP, '../..')
const OUT = path.join(APP, 'content/docs/reference/api')
const SOURCE_LINK =
  'https://github.com/pravahaone/payload-plugins/blob/main/{path}#L{line}'

/** In the order the guides list them. */
const PACKAGES = [
  'shared',
  'fields',
  'messaging',
  'translate',
  'content',
  'location',
  'publication',
  'profile',
  'payment',
  'subscription',
  'donation',
  'reservation',
  'store',
]

/** A package's folder, by its name. */
const getDir = (pkg) => path.join(ROOT, 'packages', pkg)

/** A package's manifest, by its folder's name. */
const getManifest = (pkg) =>
  JSON.parse(readFileSync(path.join(getDir(pkg), 'package.json'), 'utf8'))

/** The TypeScript entry points of a package, keyed by export path. */
const getEntryPoints = (manifest) =>
  Object.entries(manifest.exports ?? {})
    .filter(([key, file]) => !key.includes('*') && /\.tsx?$/.test(file))
    .map(([key, file]) => ({ key, file }))

/**
 * The module name TypeDoc derives from an entry point: its path relative
 * to `basePath`, without the extension and a trailing `/index`.
 */
const getModuleName = (file, base) =>
  path
    .relative(base, file)
    .replace(/\.tsx?$/, '')
    .replace(/\/index$/, '')

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const packagesWritten = []

for (const pkg of PACKAGES) {
  // The folder names the pages' paths; the manifest names the package.
  const manifest = getManifest(pkg)
  const entries = getEntryPoints(manifest)
  if (entries.length === 0) continue
  const dir = getDir(pkg)
  const base = ROOT
  const tmp = path.join(APP, '.typedoc', pkg)
  rmSync(tmp, { recursive: true, force: true })

  execFileSync(
    'pnpm',
    [
      'exec',
      'typedoc',
      '--plugin',
      'typedoc-plugin-markdown',
      '--tsconfig',
      path.join(dir, 'tsconfig.json'),
      '--basePath',
      base,
      '--sourceLinkTemplate',
      SOURCE_LINK,
      '--out',
      tmp,
      '--entryPointStrategy',
      'expand',
      '--outputFileStrategy',
      'modules',
      '--readme',
      'none',
      '--excludeExternals',
      '--skipErrorChecking',
      '--hidePageHeader',
      '--hideBreadcrumbs',
      '--useCodeBlocks',
      '--parametersFormat',
      'table',
      '--propertiesFormat',
      'table',
      '--typeDeclarationFormat',
      'table',
      '--enumMembersFormat',
      'table',
      '--logLevel',
      'Error',
      '--entryPoints',
      ...entries.map(({ file }) => path.join(dir, file)),
    ],
    { cwd: APP, stdio: 'inherit' },
  )

  // With one entry point TypeDoc writes a single README; with several, one
  // file per module, as `<module>/README.md` where other modules sit
  // beneath the module's own path.
  const target = path.join(OUT, pkg)
  mkdirSync(target, { recursive: true })
  const pages = []
  const written = []

  for (const { key, file } of entries) {
    const name =
      entries.length === 1 ? 'README' : getModuleName(path.join(dir, file), base)
    const generated = [
      path.join(tmp, `${name}.md`),
      path.join(tmp, name, 'README.md'),
    ].find((candidate) => existsSync(candidate))
    if (!generated) {
      throw new Error(
        `typedoc wrote no page for ${manifest.name} ${key} (${path.join(tmp, `${name}.md`)})`,
      )
    }
    const exportName =
      key === '.' ? manifest.name : `${manifest.name}/${key.slice(2)}`
    const slug = key === '.' ? 'index' : key.slice(2).replace(/\//g, '-')
    written.push({ generated, slug, exportName })
    pages.push(slug)
  }

  // TypeDoc links one module's page to another's by its own layout
  // (`../lib.md#x` from `client/react.md`); here every page sits in one
  // folder under its export's slug, so each link is pointed at that page,
  // and one to a page not kept (a namespace's) is left as its text.
  const slugOf = new Map(written.map(({ generated, slug }) => [generated, slug]))
  for (const { generated, slug, exportName } of written) {
    const body = readFileSync(generated, 'utf8')
      .replace(/^# .*\n/, '')
      .replace(/\[([^\]]*)\]\(([^)#\s]+\.md)(#[^)\s]*)?\)/g, (all, text, href, hash = '') => {
        if (/^[a-z]+:/.test(href)) return all
        const page = slugOf.get(path.resolve(path.dirname(generated), href))
        return page ? `[${text}](./${page}.md${hash})` : text
      })
    writeFileSync(
      path.join(target, `${slug}.md`),
      `---\ntitle: "${exportName}"\ndescription: "Exports of ${exportName}."\n---\n${body}`,
    )
  }

  writeFileSync(
    path.join(target, 'meta.json'),
    JSON.stringify({ title: manifest.name, pages }, null, 2) + '\n',
  )
  packagesWritten.push({ folder: pkg, name: manifest.name })
}

writeFileSync(
  path.join(OUT, 'meta.json'),
  JSON.stringify(
    { title: 'API', pages: packagesWritten.map(({ folder }) => folder) },
    null,
    2,
  ) + '\n',
)
writeFileSync(
  path.join(OUT, 'index.md'),
  `---\ntitle: API reference\ndescription: Every export of every package, generated from the sources by TypeDoc.\n---\n\n${packagesWritten
    .map(({ folder, name }) => `- [${name}](./${folder})`)
    .join('\n')}\n`,
)

console.log(
  `generate-api-reference: ${packagesWritten.length} packages, ${readdirSync(OUT, { recursive: true }).filter((f) => String(f).endsWith('.md')).length} pages`,
)
