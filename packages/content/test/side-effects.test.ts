import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { revalidateGlobal } from '../src/globals/revalidate-global'
import { SITEMAP_TAG } from '../src/lib/sitemap-tag'
import { contentOptionsStore, resolveContentOptions } from '../src/options'
import { revalidateRedirects } from '../src/plugins/revalidate-redirects'
import { createBiographiesCollection } from '../src/records/collections'
import { sanitizeOptions } from '../src/records/plugin'

/** A save on a site whose purge records the tags it is asked to drop. */
const recordingSave = () => {
  const tags: string[] = []
  const config = {} as Config
  contentOptionsStore.remember(
    config,
    resolveContentOptions({
      revalidate: { path: () => undefined, tag: (tag) => tags.push(tag) },
    }),
  )
  const req = (context: Record<string, unknown>) =>
    ({
      context,
      payload: { collections: {}, config, logger: { info: () => undefined } },
    }) as never
  return { req, tags }
}

describe('a write that asks for no side effects', () => {
  it('drops no cached global or redirect rule, under the shared key or the old one', () => {
    const { req, tags } = recordingSave()
    for (const context of [
      { disableSideEffects: true },
      { disableRevalidate: true },
    ]) {
      revalidateGlobal({
        doc: {},
        global: { slug: 'header' },
        req: req(context),
      } as never)
      revalidateRedirects({ doc: { id: 1 }, req: req(context) } as never)
    }
    expect(tags).toEqual([])
  })

  it('drops them where it asks nothing', () => {
    const { req, tags } = recordingSave()
    revalidateGlobal({
      doc: {},
      global: { slug: 'header' },
      req: req({}),
    } as never)
    revalidateRedirects({ doc: { id: 1 }, req: req({}) } as never)
    expect(tags).toHaveLength(2)
  })
})

describe('a biography that is published or changed', () => {
  const save = (biographyPath?: false | string) => {
    const { req, tags } = recordingSave()
    const collection = createBiographiesCollection(
      sanitizeOptions({ access: { write: () => true }, biographyPath }),
    )
    for (const hook of collection.hooks?.afterChange ?? []) {
      hook({
        collection: collection as never,
        context: {},
        doc: { _status: 'published', id: 1, slug: 'ana-ortiz' },
        operation: 'update',
        previousDoc: { _status: 'published', id: 1, slug: 'ana' },
        req: req({}),
      } as never)
    }
    return tags
  }

  it('drops the sitemap, so its page is listed', () => {
    expect(save()).toContain(SITEMAP_TAG)
  })

  it('drops nothing where biographies have no page', () => {
    expect(save(false)).toEqual([])
  })
})
