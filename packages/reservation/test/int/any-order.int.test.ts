import { describe, expect, it, vi } from 'vitest'

import type { SanitizedConfig } from 'payload'
import { fieldAffectsData } from 'payload/shared'

/**
 * Each plugin declares where it runs (`PLUGIN_ORDER`),
 * so the dev config's plugins listed backwards build what the dev config
 * builds. A plugin that forgot its order would run before the plugin whose
 * collection it extends, and the build would stop or come out different.
 * Each build loads the modules afresh: Payload marks a block it has
 * sanitized and leaves a marked one out of the next config's blocks, and a
 * module's blocks are objects every build in a process shares.
 */

const getShape = ({ collections, globals }: SanitizedConfig) => ({
  collections: collections.map(({ fields, slug }) => [
    slug,
    fields.flatMap((field) => (fieldAffectsData(field) ? [field.name] : [])),
  ]),
  globals: globals.map(({ slug }) => slug),
})

const forwards = async () => {
  vi.resetModules()
  const { default: listed } = await import('../../dev/payload.config')
  return getShape(await listed)
}

const backwards = async () => {
  vi.resetModules()
  const [{ buildConfig }, { appConfig, appPlugins }] = await Promise.all([
    import('payload'),
    import('../../dev/app'),
  ])
  // Each kept whole: `content()` is a list a site spreads as it comes.
  return getShape(await buildConfig(appConfig(appPlugins().reverse().flat())))
}

// Backwards at the granularity a site controls: the entries of its
// `plugins` list, each factory's own plugins kept in their order.
describe("the app's plugin entries, listed backwards", () => {
  it('build what they build in the order the dev config lists them', async () => {
    const listed = await forwards()
    expect(listed.collections.length).toBeGreaterThan(10)
    expect(await backwards()).toEqual(listed)
  })
})
