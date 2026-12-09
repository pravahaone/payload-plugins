import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { revalidateGlobal } from '../src/globals/revalidate-global'
import { contentOptionsStore, resolveContentOptions } from '../src/options'
import { revalidateRedirects } from '../src/plugins/revalidate-redirects'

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
      payload: { config, logger: { info: () => undefined } },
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
