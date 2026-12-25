// A plugin that imports another plugin of this repository names it as a
// required peer, so an app has one copy of each plugin: the one the app
// lists in its config. Under `dependencies` a package manager may install a
// second copy beside the app's when the two versions differ. The plugin's
// own tests need the sibling too, so it is also under `devDependencies`.
//
// A package names another package of this repository at `workspace:*`, which
// a release publishes as that exact version, so the packages of one release
// are installed together or the package manager says which one is not.
//
// The lint and TypeScript configs under `tools/` are not published, so the
// root manifest lists them, never a package: npm serves its whole manifest.

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '../../packages')
const packages = readdirSync(root)
  .map((dir) => path.join(root, dir))
  .filter((dir) => existsSync(path.join(dir, 'package.json')))
  .map((dir) => ({
    dir,
    manifest: JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')),
  }))

const isPlugin = (name) => name.startsWith('@pravahaone/payload-')

/** The source files under `dir`, tests left out. */
const getSources = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => /\.[cm]?[jt]sx?$/.test(file))
    .filter((file) => !/\.test\.[cm]?[jt]sx?$|\/__tests__\//.test(file))

// A static or dynamic import, a re-export or a `require` of a plugin's entry.
const IMPORTED =
  /(?:from|import|require)\s*\(?\s*['"](@pravahaone\/payload-[a-z-]+)(?:\/[^'"]*)?['"]/g

/** The plugins of this repository that the package's `src/` imports. */
const getImported = ({ dir, manifest }) => [
  ...new Set(
    getSources(path.join(dir, 'src')).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(IMPORTED)]
        .map((match) => match[1])
        .filter((name) => name !== manifest.name),
    ),
  ),
]

test('no package has a plugin of this repository under dependencies', () => {
  assert.ok(packages.length > 0)
  const found = packages.flatMap(({ manifest }) =>
    Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
    })
      .filter(isPlugin)
      .map((name) => `${manifest.name} has ${name}`),
  )
  assert.deepEqual(found, [])
})

test('a plugin that src imports is a required peer and a devDependency', () => {
  const imports = packages.map((each) => [each.manifest, getImported(each)])
  assert.ok(imports.some(([, imported]) => imported.length > 0))
  const faults = imports.flatMap(([manifest, imported]) =>
    imported.flatMap((name) => [
      ...(manifest.peerDependencies?.[name]
        ? []
        : [`${manifest.name} imports ${name}, which is not a peer`]),
      ...(manifest.peerDependenciesMeta?.[name]?.optional
        ? [`${manifest.name} imports ${name}, which is an optional peer`]
        : []),
      ...(manifest.devDependencies?.[name]
        ? []
        : [`${manifest.name} imports ${name}, which is not a devDependency`]),
    ]),
  )
  assert.deepEqual(faults, [])
})

test('a range between packages of this repository is workspace:*', () => {
  const found = packages.flatMap(({ manifest }) =>
    [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]
      .flatMap((section) =>
        Object.entries(manifest[section] ?? {}).map(([name, range]) => ({
          name,
          range,
          section,
        })),
      )
      .filter(({ name }) => name.startsWith('@pravahaone/'))
      .filter(({ range }) => range !== 'workspace:*')
      .map(
        ({ name, range, section }) =>
          `${manifest.name} has ${name} at ${range} under ${section}`,
      ),
  )
  assert.deepEqual(found, [])
})

test('no published manifest names a private package of this repository', () => {
  const tools = path.join(root, '../tools')
  const unpublished = readdirSync(tools)
    .map((dir) => path.join(tools, dir, 'package.json'))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')).name)
  assert.ok(unpublished.length > 0)
  const found = packages.flatMap(({ manifest }) =>
    unpublished
      .filter((name) => manifest.devDependencies?.[name])
      .map((name) => `${manifest.name} has ${name}`),
  )
  assert.deepEqual(found, [])
})
