import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type Endpoint,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'

/**
 * The catalog as spreadsheets, against a real database: a code of the
 * store's own (`sku`) that two rows may not share, an import that updates
 * the row its code names, and the columns that name a product, a category
 * or a variant type by the code a person reads.
 */

let payload: Payload
const stamp = Date.now().toString(36)

type User = { collection?: string; email: string; id: number | string }

const createUser = async (roles: string[]): Promise<User> =>
  ({
    ...((await payload.create({
      collection: 'users',
      data: {
        email: `${(roles[0] ?? 'member').replace(':', '-')}-${stamp}-${crypto.randomUUID()}@example.test`,
        password: 'int-test-password-1',
        grants: roles.map((role) => ({ note: 'test', role })),
      } as never,
      overrideAccess: true,
    })) as User),
    collection: 'users',
  }) as User

let admin: User

/** An import as the panel makes one, run by the job queue as the site's runner would. */
const importCsv = async (
  collectionSlug: string,
  csv: string,
  options: { importMode?: string; matchField?: string; user?: User } = {},
) => {
  const data = Buffer.from(csv)
  const created = (await payload.create({
    collection: 'imports' as never,
    data: {
      collectionSlug,
      importMode: options.importMode ?? 'create',
      ...(options.matchField ? { matchField: options.matchField } : {}),
    } as never,
    file: {
      data,
      mimetype: 'text/csv',
      name: `${collectionSlug}-${crypto.randomUUID()}.csv`,
      size: data.length,
    },
    overrideAccess: false,
    user: (options.user ?? admin) as never,
  })) as { id: number | string }
  // Only the import's job: the suites before this one leave theirs queued.
  await payload.jobs.run({
    limit: 100,
    overrideAccess: true,
    where: { taskSlug: { equals: 'createCollectionImport' } },
  } as never)
  return (await payload.findByID({
    collection: 'imports' as never,
    depth: 0,
    id: created.id,
    overrideAccess: true,
  })) as unknown as {
    status: string
    summary?: { imported?: number; issues?: number; updated?: number }
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  admin = await createUser(['superuser'])
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the catalog as spreadsheets', () => {
  it('refuses a second product with the same sku, and lets any number go without one', async () => {
    const product = (sku?: string) =>
      payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          priceInUSD: 1000,
          priceInUSDEnabled: true,
          ...(sku === undefined ? {} : { sku }),
          title: `Mug ${crypto.randomUUID()}`,
          weight: 100,
        } as never,
        overrideAccess: true,
      })
    await product(`MUG-${stamp}`)
    await expect(product(`MUG-${stamp}`)).rejects.toThrow()
    await product()
    await product('  ')
    await product()
  })

  it('updates the product an import row names by its sku, and adds the rest', async () => {
    const category = await payload.create({
      collection: 'categories',
      data: { slug: `prints-${stamp}`, title: `Prints ${stamp}` } as never,
      overrideAccess: true,
    })
    const kept = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        priceInUSD: 1500,
        priceInUSDEnabled: true,
        sku: `CARD-${stamp}`,
        title: `Card ${stamp}`,
        weight: 20,
      } as never,
      overrideAccess: true,
    })
    const result = await importCsv(
      'products',
      [
        'sku,title,priceInUSD,priceInUSDEnabled,weight,categories_0',
        `CARD-${stamp},Card ${stamp},1800,true,20,`,
        `POSTER-${stamp},Poster ${stamp},2500,true,200,prints-${stamp}`,
      ].join('\n'),
      { importMode: 'upsert', matchField: 'sku' },
    )
    expect(result.summary).toMatchObject({ imported: 1, issues: 0, updated: 1 })
    const updated = await payload.findByID({
      collection: 'products',
      depth: 0,
      id: kept.id,
      overrideAccess: true,
    })
    expect(updated.priceInUSD).toBe(1800)
    const { docs } = await payload.find({
      collection: 'products',
      depth: 0,
      overrideAccess: true,
      where: { sku: { equals: `POSTER-${stamp}` } },
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]!.categories).toEqual([category.id])
  })

  it('reads a variant’s product from its slug or sku, a draft’s and a code of digits too, and an option’s type from its name', async () => {
    const shirt = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        slug: `shirt-${stamp}`,
        sku: `SHIRT-${stamp}`,
        title: `Shirt ${stamp}`,
        weight: 200,
      } as never,
      overrideAccess: true,
    })
    const size = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `size-${stamp}` } as never,
      overrideAccess: true,
    })
    const options = await importCsv(
      'variantOptions',
      [
        'label,value,variantType',
        `Small,small-${stamp},size-${stamp}`,
        `Medium,medium-${stamp},size-${stamp}`,
      ].join('\n'),
    )
    expect(options.summary).toMatchObject({ imported: 2, issues: 0 })
    const { docs: sizes } = await payload.find({
      collection: 'variantOptions',
      depth: 0,
      overrideAccess: true,
      sort: '-value',
      where: { variantType: { equals: size.id } },
    })
    expect(sizes.map((option) => option.value)).toEqual([
      `small-${stamp}`,
      `medium-${stamp}`,
    ])

    // A code of digits alone, as a barcode used for a code is.
    const numbered = String(Date.now())
    const mug = await payload.create({
      collection: 'products',
      data: {
        _status: 'draft',
        enableVariants: true,
        sku: numbered,
        title: `Mug ${stamp}`,
        weight: 300,
      } as never,
      draft: true,
      overrideAccess: true,
    })
    const variants = await importCsv(
      'variants',
      [
        'sku,product,options_0,priceInUSD,priceInUSDEnabled',
        `SHIRT-S-${stamp},shirt-${stamp},${sizes[0]!.id},2000,true`,
        `SHIRT-M-${stamp},SHIRT-${stamp},${sizes[1]!.id},2100,true`,
        `MUG-S-${stamp},${numbered},${sizes[0]!.id},900,true`,
      ].join('\n'),
    )
    expect(variants.summary).toMatchObject({ imported: 3, issues: 0 })
    const { docs: mugs } = await payload.find({
      collection: 'variants',
      depth: 0,
      draft: true,
      overrideAccess: true,
      where: { product: { equals: mug.id } },
    })
    expect(mugs.map((variant) => variant.sku)).toEqual([`MUG-S-${stamp}`])
    const { docs } = await payload.find({
      collection: 'variants',
      depth: 0,
      overrideAccess: true,
      sort: 'sku',
      where: { product: { equals: shirt.id } },
    })
    expect(docs.map((variant) => variant.sku)).toEqual([
      `SHIRT-M-${stamp}`,
      `SHIRT-S-${stamp}`,
    ])
  })

  it('keeps a variant on the product its file names by id, and tries a code’s keys in order', async () => {
    const product = (data: Record<string, unknown>) =>
      payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          enableVariants: true,
          title: `Kept ${crypto.randomUUID()}`,
          weight: 100,
          ...data,
        } as never,
        overrideAccess: true,
      })
    const named = await product({ sku: `KEPT-${stamp}` })
    // Another product whose code is the first one's id, as an export writes it.
    const lookalike = await product({ sku: String(named.id) })
    const bySku = await product({ sku: `pin-${stamp}` })
    await product({ slug: `pin-${stamp}` })
    const size = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `kept-size-${stamp}` } as never,
      overrideAccess: true,
    })
    const option = await payload.create({
      collection: 'variantOptions',
      data: {
        label: 'One',
        value: `kept-one-${stamp}`,
        variantType: size.id,
      } as never,
      overrideAccess: true,
    })
    const variants = await importCsv(
      'variants',
      [
        'sku,product,options_0,priceInUSD,priceInUSDEnabled',
        `KEPT-1-${stamp},${named.id},${option.id},1000,true`,
        `PIN-1-${stamp},pin-${stamp},${option.id},1000,true`,
      ].join('\n'),
    )
    expect(variants.summary).toMatchObject({ imported: 2, issues: 0 })
    const getProduct = async (sku: string) =>
      (
        await payload.find({
          collection: 'variants',
          depth: 0,
          overrideAccess: true,
          where: { sku: { equals: sku } },
        })
      ).docs[0]?.product
    expect(String(await getProduct(`KEPT-1-${stamp}`))).toBe(String(named.id))
    expect(String(await getProduct(`KEPT-1-${stamp}`))).not.toBe(
      String(lookalike.id),
    )
    expect(String(await getProduct(`PIN-1-${stamp}`))).toBe(String(bySku.id))
  })

  it('exports the orders for the books: a row an order, its amounts in dollars', async () => {
    const fulfillment = await createUser(['store:fulfillment'])
    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 2650,
        contactPhone: '+13125550100',
        currency: 'USD',
        customerEmail: `books-${stamp}@example.test`,
        fulfillmentMethod: 'ship',
        items: [],
        lines: {
          discounts: [
            { amount: 200, kind: 'volume', label: '10% off', percent: 10 },
            { amount: 100, kind: 'coupon', label: 'SPRING' },
          ],
          shipping: { amount: 400, label: 'Domestic' },
          subtotal: 2000,
          tax: { amount: 550, rate: 8 },
          total: 2650,
        },
        payment: { method: 'card', refundedAmount: 500, status: 'paid' },
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as { id: number | string }
    const download = (
      payload.config.collections.find(
        (collection) => collection.slug === 'exports',
      )!.endpoints as Endpoint[]
    ).find((endpoint) => endpoint.path === '/download')!
    // The panel sends the list's columns as the fields: the books' shape
    // stands whatever they are.
    const csvAs = async (user: User) => {
      const req = await createPayloadRequest({ payload, user: user as never })
      req.json = async () => ({
        data: {
          collectionSlug: 'orders',
          fields: ['id', 'customerEmail', 'createdAt'],
          format: 'csv',
          where: { id: { equals: order.id } },
        },
      })
      return (await (download.handler(req) as Promise<Response>)).text()
    }
    const [header, row] = (await csvAs(fulfillment)).trim().split('\n')
    // Payload puts the columns the collection has first.
    const booked = Object.fromEntries(
      header!.split(',').map((name, index) => [name, row!.split(',')[index]]),
    )
    expect(booked).toEqual({
      currency: 'USD',
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      discounts: '3.00',
      fulfillment: 'ship',
      orderNumber: expect.stringMatching(/^[0-9A-F-]{8}$/),
      paymentMethod: 'card',
      paymentStatus: 'paid',
      refunded: '5.00',
      shipping: '4.00',
      status: 'processing',
      subtotal: '20.00',
      tax: '5.50',
      taxIncluded: 'no',
      taxRate: '8',
      total: '26.50',
    })
    // Someone who keeps the catalog reads no order.
    const merchandiser = await createUser(['store:merchandiser'])
    expect((await csvAs(merchandiser)).trim().split('\n')).toHaveLength(1)
  })

  it('shows a file of the import only to staff whose permissions cover its collection', async () => {
    const merchandiser = await createUser(['store:merchandiser'])
    const fulfillment = await createUser(['store:fulfillment'])
    const made = await importCsv(
      'categories',
      ['slug,title', `cards-${stamp},Cards ${stamp}`].join('\n'),
      { user: merchandiser },
    )
    expect(made.status).toBe('completed')
    const seen = (user: User) =>
      payload.find({
        collection: 'imports' as never,
        depth: 0,
        overrideAccess: false,
        user: user as never,
      })
    expect((await seen(merchandiser)).totalDocs).toBeGreaterThan(0)
    expect((await seen(fulfillment)).totalDocs).toBe(0)
    await expect(
      importCsv('categories', 'slug,title\nx,X', { user: fulfillment }),
    ).rejects.toThrow()
  })
})
