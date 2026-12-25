// A package installs outside the workspace as a third party takes it: built, packed with `pnpm pack`, and installed
// with npm into a bare project in a temporary directory, from the tarball
// and nothing of the workspace. Installed with its required peers alone,
// the tarball must hold only `dist/` and its manifest, its optional peers
// must stay out, and every entry that asks for no optional peer must
// load. Then each entry's peer is
// added at the version the workspace builds against, and that entry must
// load too, and a package that says what it does with them (`smoke`) does
// it. Last, a file that imports every entry type-checks against the
// declarations shipped, every import they make resolved, under TypeScript
// 7 and under 6.0, and no declaration has an inferred type that names a
// fallback. A workspace
// package it depends on is packed and installed beside it, at this
// commit's version, which npm may not have yet.
//
// It needs the registry, so it is CI's and `pnpm check:install`, not part
// of `pnpm check`. A package is checked once it has a plan (`PLANS`).
//
// Each prints what it brings beyond the peers it requires from outside this
// repository (a plugin it requires is packed beside it and counted), packages
// and kilobytes, against the figures last recorded beside this script, so
// "requires nothing of the platform" is a number.
//
// Usage: node tools/scripts/check-install.mjs [package…] [--record]
//        (exit 1 on failure; --record writes the figures of the packages
//        run, so after a change to a workspace package the others pack
//        beside, record every plan)

import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * The packages checked, and of each what its manifest cannot say: the
 * optional peers an entry needs to load (`needs`), the entries of types
 * alone, and what the package does once loaded (`smoke`). Its entries, its
 * required peers and the workspace packages packed beside it are its
 * manifest's. Every entry loads under plain Node, with no bundler: one that
 * imports a module of Next names its file (`next/cache.js`), since `next`
 * has no `exports` map.
 */
const PLANS = {
  '@pravahaone/payload-content': {
    needs: {
      './client/react': ['@tanstack/react-query'],
      './server': ['next', 'next-intl'],
    },
    types: ['./types'],
  },
  '@pravahaone/payload-donation': {
    needs: { './client/react': ['@tanstack/react-query'] },
    types: ['./types'],
  },
  '@pravahaone/payload-fields': {
    needs: {
      './address': ['lib-address'],
      './address/client': [
        '@payloadcms/ui',
        'lib-address',
        'react',
        'react-dom',
      ],
      './address/react': ['lib-address', 'react'],
      './data-url/client': ['@payloadcms/ui', 'react', 'react-dom'],
      './day/client': ['@payloadcms/ui', 'react', 'react-dom'],
      './phone': ['libphonenumber-js'],
      './phone/client': ['@payloadcms/ui', 'react', 'react-dom'],
      './seo': ['@payloadcms/plugin-seo'],
    },
  },
  '@pravahaone/payload-location': {
    needs: { './server': ['next'] },
    types: ['./types'],
  },
  '@pravahaone/payload-messaging': {
    // One mail through the site's own adapter, with the sender filled in.
    smoke: `
      const { messagingPlugin } = await import('@pravahaone/payload-messaging')
      const sent = []
      const adapter = () => ({ defaultFromAddress: 'adapter@example.com', defaultFromName: 'Adapter', name: 'app', sendEmail: async (message) => { sent.push(message) } })
      const config = await messagingPlugin({ mail: { sender: { address: 'notices@example.com', name: 'Example Organization' } } })({ collections: [], email: adapter, plugins: [] })
      await (await config.email)({ payload: { collections: {}, config } }).sendEmail({ subject: 'Hello', text: 'Hello', to: 'reader@real.tld' })
      if (sent[0]?.from !== 'Example Organization <notices@example.com>') throw new Error('sent ' + JSON.stringify(sent))
    `,
  },
  '@pravahaone/payload-payment': {
    // The main entry loads without `stripe`; the Stripe adapter needs it.
    needs: {
      './client/react': ['@tanstack/react-query'],
      './stripe': ['stripe'],
    },
    types: ['./types'],
  },
  '@pravahaone/payload-profile': {
    needs: { './client/react': ['@tanstack/react-query'] },
    types: ['./types'],
  },
  '@pravahaone/payload-publication': { types: ['./types'] },
  '@pravahaone/payload-reservation': {
    needs: { './client/react': ['@tanstack/react-query'] },
    types: ['./types'],
  },
  '@pravahaone/payload-store': {
    needs: {
      './client/react': ['@tanstack/react-query'],
      './import-export': ['@payloadcms/plugin-import-export'],
    },
    types: ['./types'],
  },
  '@pravahaone/payload-subscription': {
    needs: { './client/react': ['@tanstack/react-query'] },
    types: ['./types'],
  },
  '@pravahaone/payload-translate': {
    needs: { './google-cloud': ['@google-cloud/translate'] },
  },
  '@pravahaone/shared': {
    needs: { './payload': ['payload'], './zones': ['@date-fns/tz'] },
  },
}

/**
 * The packages under a site's `node_modules`, nested ones included, and
 * their size on disk in kilobytes.
 */
const footprint = (project) => {
  const modules = join(project, 'node_modules')
  if (!existsSync(modules)) return { kb: 0, packages: 0 }
  const count = (dir) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .reduce((sum, entry) => {
        const path = join(dir, entry.name)
        if (entry.name.startsWith('@')) return sum + count(path)
        const nested = join(path, 'node_modules')
        return (
          sum +
          (existsSync(join(path, 'package.json')) ? 1 : 0) +
          (existsSync(nested) ? count(nested) : 0)
        )
      }, 0)
  return {
    kb: Number(run('du', ['-sk', modules], project).split('\t')[0]),
    packages: count(modules),
  }
}

/**
 * What each package brought on the last recorded run, beside this script:
 * a run prints its figures against them, and `--record` writes them.
 */
const FIGURES = join(ROOT, 'tools/scripts/check-install.figures.json')
const recorded = existsSync(FIGURES)
  ? JSON.parse(readFileSync(FIGURES, 'utf8'))
  : {}
const figures = {}

const run = (command, args, cwd) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

/**
 * The newest TypeScript 6.0 release: the workspace builds with 7, and a site
 * that stays on 6.0 must read the declarations too.
 */
const TYPESCRIPT_6 = '6.0.3'

/** The version of `name` the package is built and tested against. */
const builtAgainst = (dir, name) =>
  JSON.parse(
    readFileSync(join(ROOT, dir, 'node_modules', name, 'package.json'), 'utf8'),
  ).version

const specifier = (name, entry) =>
  entry === '.' ? name : `${name}/${entry.slice(2)}`

const loads = (project, spec) =>
  run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const m = await import(${JSON.stringify(spec)}); if (Object.keys(m).length === 0) throw new Error('exports nothing')`,
    ],
    project,
  )

/** `name` built, where it has a build, and packed into `into`; its tarball's path. */
const pack = (name, into) => {
  mkdirSync(into)
  run('pnpm', ['--filter', name, 'run', '--if-present', 'build'], ROOT)
  run('pnpm', ['--filter', name, 'pack', '--pack-destination', into], ROOT)
  return join(
    into,
    readdirSync(into).find((file) => file.endsWith('.tgz')),
  )
}

/** An empty project in `scratch`, and `npm install` run in it. */
const bareProject = (scratch) => {
  const project = join(scratch, 'project')
  mkdirSync(project)
  writeFileSync(
    join(project, 'package.json'),
    JSON.stringify({ name: 'bare-project', private: true, type: 'module' }),
  )
  return {
    project,
    npm: (...args) =>
      run('npm', ['install', '--no-audit', '--no-fund', ...args], project),
  }
}

const getManifest = (dir) =>
  JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'))

/** Every workspace package's directory, by name. */
const DIRS = Object.fromEntries(
  readdirSync(join(ROOT, 'packages'))
    .filter((dir) => existsSync(join(ROOT, 'packages', dir, 'package.json')))
    .map((dir) => [getManifest(`packages/${dir}`).name, `packages/${dir}`]),
)

/**
 * The workspace packages `name` depends on or requires as peers, and theirs.
 * A plugin names another plugin as a peer, so the peers are followed too.
 */
const getWorkspace = (name, found = new Set()) => {
  const {
    dependencies = {},
    peerDependencies = {},
    peerDependenciesMeta = {},
  } = getManifest(DIRS[name])
  const required = Object.keys(peerDependencies).filter(
    (peer) => !peerDependenciesMeta[peer]?.optional,
  )
  for (const needed of [...Object.keys(dependencies), ...required]) {
    if (!DIRS[needed] || found.has(needed)) continue
    found.add(needed)
    getWorkspace(needed, found)
  }
  return found
}

const check = (name, { needs = {}, smoke, types = [] }) => {
  const scratch = mkdtempSync(join(tmpdir(), 'pravaha-install-'))
  try {
    const dir = DIRS[name]
    const manifest = getManifest(dir)
    const { peerDependencies = {}, peerDependenciesMeta = {} } = manifest
    const requires = Object.keys(peerDependencies).filter(
      (peer) => !peerDependenciesMeta[peer]?.optional,
    )
    // A required peer still in the workspace is packed beside it, as one it
    // depends on is, at this commit's version, which npm may not have yet.
    const workspace = [...getWorkspace(name)]
    // Every entry it publishes but a pattern; one of types alone has nothing to load.
    const entries = Object.fromEntries(
      Object.keys(manifest.publishConfig?.exports ?? manifest.exports)
        .filter((entry) => !entry.includes('*') && !types.includes(entry))
        .map((entry) => [entry, needs[entry] ?? []]),
    )
    const tarball = pack(name, join(scratch, 'own'))
    const beside = workspace.map((dependency, index) =>
      pack(dependency, join(scratch, `workspace-${index}`)),
    )
    // What a package ships beside `dist/` is data it names in `files`.
    const data = manifest.files.filter((path) => path !== 'dist')
    const outside = run('tar', ['-tzf', tarball], scratch)
      .split('\n')
      .filter(Boolean)
      .filter(
        (path) =>
          !/^package\/(dist\/|package\.json$|README\.md$|LICENSE)/.test(path) &&
          !data.some((named) => path.startsWith(`package/${named}/`)),
      )
    if (outside.length > 0) {
      throw new Error(
        `the tarball holds more than dist/ and its data: ${outside.join(', ')}`,
      )
    }

    const { project, npm } = bareProject(scratch)
    // Its required peers, and those of the workspace packages packed beside
    // it, each at the version its own package builds against.
    const pinned = new Map(
      requires
        .filter((peer) => !DIRS[peer])
        .map((peer) => [peer, `${peer}@${builtAgainst(dir, peer)}`]),
    )
    for (const each of workspace) {
      const { peerDependencies = {}, peerDependenciesMeta = {} } = getManifest(
        DIRS[each],
      )
      for (const peer of Object.keys(peerDependencies)) {
        if (peerDependenciesMeta[peer]?.optional || pinned.has(peer)) continue
        if (!DIRS[peer])
          pinned.set(peer, `${peer}@${builtAgainst(DIRS[each], peer)}`)
      }
    }
    // What the package brings is measured against a site that already has
    // those peers: the packages and bytes the tarball adds to them.
    if (pinned.size > 0) npm(...pinned.values())
    const before = footprint(project)
    const inProject = (peer) => existsSync(join(project, 'node_modules', peer))
    // An optional peer a required peer brings (`next`, through
    // plugin-search) is the site's already, not the package's.
    const peers = [...new Set(Object.values(entries).flat())]
    const projectHad = peers.filter(inProject)
    // The peers named again: left to npm, a range such as Payload's would
    // take its newest prerelease.
    npm(tarball, ...beside, ...pinned.values())
    const after = footprint(project)
    const brings = {
      kb: after.kb - before.kb,
      packages: after.packages - before.packages,
    }

    const present = peers.filter(
      (peer) => inProject(peer) && !projectHad.includes(peer),
    )
    if (present.length > 0) {
      throw new Error(`optional peers installed with it: ${present.join(', ')}`)
    }
    for (const [entry, needs] of Object.entries(entries)) {
      if (needs.length === 0) loads(project, specifier(name, entry))
    }

    if (peers.length > 0)
      npm(...peers.map((peer) => `${peer}@${builtAgainst(dir, peer)}`))
    for (const entry of Object.keys(entries))
      loads(project, specifier(name, entry))
    if (smoke)
      run(process.execPath, ['--input-type=module', '-e', smoke], project)
    // An entry of types alone is held to the type check, having nothing to load.
    const typed = [...Object.keys(entries), ...types]

    npm(`@types/node@${builtAgainst(dir, '@types/node')}`)
    // Payload's own declarations do not pass a strict check, so declaration
    // files are skipped, and an import a skipped file cannot resolve turns
    // its export into `any` without a word. So the type check also traces
    // module resolution, and any import of the package's own declarations
    // left unresolved fails it.
    writeFileSync(
      join(project, 'consumer.ts'),
      typed
        .map(
          (entry, index) =>
            `import type * as entry${index} from '${specifier(name, entry)}'\nexport type Entry${index} = typeof entry${index}\n`,
        )
        .join(''),
    )
    writeFileSync(
      join(project, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          lib: ['DOM', 'ES2022'],
          module: 'esnext',
          moduleResolution: 'bundler',
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          target: 'ES2022',
          types: ['node'],
        },
        files: ['consumer.ts'],
      }),
    )
    const own = join(project, 'node_modules', name)
    // A build has no generated types, so a type left to inference is
    // written resolved: Payload's untyped document or the package's own
    // fallback, where a site has its generated type. `tsc` writes
    // `import("…")` only for a type it inferred.
    const collapsed = readdirSync(join(own, 'dist'), { recursive: true })
      .filter((file) => file.endsWith('.d.ts'))
      .filter((file) =>
        /import\("(payload"\)\.JsonObject|[^"]*types\.fallback"\))/.test(
          readFileSync(join(own, 'dist', file), 'utf8'),
        ),
      )
    if (collapsed.length > 0) {
      throw new Error(
        `declarations infer a fallback type where an app has its own; write the return type: ${collapsed.join(', ')}`,
      )
    }
    // A site may compile with the TypeScript the workspace builds with, or
    // stay on 6.0.
    for (const typescript of [
      `typescript@${builtAgainst(dir, 'typescript')}`,
      `typescript@${TYPESCRIPT_6}`,
    ]) {
      npm(typescript)
      const trace = run(
        join(project, 'node_modules/.bin/tsc'),
        ['-p', 'tsconfig.json', '--traceResolution'],
        project,
      )
      const unresolved = []
      let from = ''
      for (const line of trace.split('\n')) {
        const resolving =
          /^======== Resolving module '(.+)' from '(.+)'\. ========$/.exec(line)
        if (resolving) from = resolving[2]
        const missed =
          /^======== Module name '(.+)' was not resolved\. ========$/.exec(line)
        // Its own files only: a dependency nested under it answers for its own.
        const mine =
          from.startsWith(own) &&
          !from.slice(own.length).includes('/node_modules/')
        if (missed && mine)
          unresolved.push(`${missed[1]} (${from.slice(own.length + 1)})`)
      }
      if (unresolved.length > 0) {
        throw new Error(
          `declarations import what does not resolve under ${typescript}: ${unresolved.join(', ')}`,
        )
      }
    }
    const last = recorded[name]
    console.log(
      `check-install: ${name} installs, loads and type-checks; it brings ${brings.packages} packages, ${brings.kb} KB beyond its required peers from outside this repository${last ? ` (recorded: ${last.packages}, ${last.kb} KB)` : ''}`,
    )
    figures[name] = brings
    return true
  } catch (error) {
    const detail = [error.stdout, error.stderr, error.message]
      .filter(Boolean)
      .join('\n')
      .trim()
    console.error(`check-install: ${name}: ${detail}`)
    return false
  } finally {
    rmSync(scratch, { force: true, recursive: true })
  }
}

const record = process.argv.includes('--record')
const names = process.argv.slice(2).filter((arg) => !arg.startsWith('--'))
const chosen = names.length > 0 ? names : Object.keys(PLANS)
const unknown = chosen.filter((name) => !PLANS[name])
if (unknown.length > 0) {
  console.error(
    `check-install: no plan for ${unknown.join(', ')}; plans: ${Object.keys(PLANS).join(', ')}`,
  )
  process.exit(1)
}
const results = chosen.map((name) => check(name, PLANS[name]))
if (record && results.every(Boolean)) {
  writeFileSync(
    FIGURES,
    `${JSON.stringify({ ...recorded, ...figures }, null, 2)}\n`,
  )
}
process.exit(results.every(Boolean) ? 0 : 1)
