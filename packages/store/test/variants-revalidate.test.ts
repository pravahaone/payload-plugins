import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CollectionConfig, Config } from 'payload'

import { variantsOverride } from '../src/collections/variants'
import { resolveStoreOptions, storeOptionsStore } from '../src/options'

const purged: string[] = []
// One language, and the site's purge recording the paths it is asked to drop.
const config = { localization: false } as unknown as Config
storeOptionsStore.remember(
  config,
  resolveStoreOptions({
    revalidate: {
      path: (path: string) => purged.push(path),
      tag: () => undefined,
    },
  } as never),
)

const collection = variantsOverride({
  slugMap: { media: 'media', users: 'users' },
  weightUnit: 'kg',
} as never)({
  defaultCollection: { slug: 'variants', fields: [] } as CollectionConfig,
})
const afterChange = collection.hooks?.afterChange?.[0] as (
  args: object,
) => Promise<unknown>
const afterDelete = collection.hooks?.afterDelete?.[0] as (
  args: object,
) => Promise<unknown>

const find = vi.fn(async ({ where }: { where: { id: { in: number[] } } }) => ({
  docs: where.id.in.map((id) => ({ slug: `product-${id}` })),
}))
const req = (context = {}) => ({ context, payload: { config, find } })

beforeEach(() => {
  purged.length = 0
  find.mockClear()
})

describe('a variant purges its product page', () => {
  it('after a published change, by the product it belongs to', async () => {
    await afterChange({
      doc: { id: 1, _status: 'published', product: 7 },
      previousDoc: { id: 1, _status: 'published', product: { id: 7 } },
      req: req(),
    })
    expect(purged).toEqual(['/en/store/products/product-7'])
  })

  it('after an unpublish, and after a delete', async () => {
    await afterChange({
      doc: { id: 1, _status: 'draft', product: 7 },
      previousDoc: { id: 1, _status: 'published', product: 7 },
      req: req(),
    })
    await afterDelete({ doc: { id: 1, product: 8 }, req: req() })
    expect(purged).toEqual([
      '/en/store/products/product-7',
      '/en/store/products/product-8',
    ])
  })

  it('never for a draft, a variant without a product, or a seed', async () => {
    await afterChange({
      doc: { id: 1, _status: 'draft', product: 7 },
      previousDoc: { id: 1, _status: 'draft', product: 7 },
      req: req(),
    })
    await afterChange({ doc: { id: 2 }, previousDoc: {}, req: req() })
    await afterChange({
      doc: { id: 4, product: null },
      previousDoc: undefined,
      req: req(),
    })
    await afterDelete({ doc: { id: 5, product: null }, req: req() })
    await afterChange({
      doc: { id: 3, product: 7 },
      previousDoc: {},
      req: req({ disableRevalidate: true }),
    })
    await afterChange({
      doc: { id: 6, product: 7 },
      previousDoc: {},
      req: req({ disableSideEffects: true }),
    })
    expect(find).not.toHaveBeenCalled()
    expect(purged).toEqual([])
  })
})
