import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/payload.config'

/**
 * The store against a real database: what the plugin installs and how
 * the module shaped it, the registrations other modules read, the users
 * join the checkout depends on, the pickup flag on locations, and the
 * plugin's own stock decrement running against a collection that has no
 * flat stock column.
 */

let payload: Payload
const collections = () =>
  payload.collections as unknown as Record<
    string,
    Payload['collections'][keyof Payload['collections']] | undefined
  >
const stamp = Date.now().toString(36)

type User = { email: string; id: number | string }

const createUser = async (roles: string[]): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${roles[0] ?? 'member'}-${stamp}-${crypto.randomUUID()}@example.test`,
      password: 'int-test-password-1',
      grants: roles.includes('admin')
        ? [{ note: 'test', role: 'superuser' }]
        : [],
    } as never,
    overrideAccess: true,
  })) as User

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the store', () => {
  it('installs the plugin collections and its own, shaped as decided', () => {
    for (const slug of [
      'products',
      'variants',
      'variantTypes',
      'variantOptions',
      'carts',
      'orders',
      'transactions',
      'categories',
      'product-collections',
    ]) {
      expect(collections()[slug], slug).toBeDefined()
    }
    // The plugin's address book is left out: saved addresses are the
    // profile's. An order and its transaction keep the address they ship
    // to, in the fields plugin's parts.
    expect(collections().addresses).toBeUndefined()
    for (const [slug, name] of [
      ['orders', 'shippingAddress'],
      ['transactions', 'billingAddress'],
    ] as const) {
      const group = collections()[slug]!.config.flattenedFields.find(
        (field) => field.name === name,
      )
      expect(
        group && 'flattenedFields' in group
          ? group.flattenedFields.map((part) => part.name)
          : null,
        slug,
      ).toEqual([
        'recipient',
        'organization',
        'streetAddress',
        'extendedAddress',
        'dependentLocality',
        'locality',
        'region',
        'postalCode',
        'country',
      ])
    }
    expect(payload.collections.products!.config.versions?.drafts).toBeTruthy()
    for (const slug of ['orders', 'transactions', 'carts']) {
      expect(collections()[slug]!.config.versions, slug).toBeFalsy()
    }
    const fieldNames = (slug: string) =>
      collections()[slug]!.config.fields.flatMap((field) =>
        fieldAffectsData(field) ? [field.name] : [],
      )
    expect(fieldNames('products')).not.toContain('inventory')
    expect(fieldNames('products')).toContain('inventoryByLocation')
    expect(fieldNames('variants')).not.toContain('inventory')
    expect(fieldNames('variants')).toContain('inventoryByLocation')
    expect(fieldNames('orders')).not.toContain('accessToken')
    expect(fieldNames('orders')).toContain('pickupLocation')
    expect(fieldNames('users')).toContain('cart')
    expect(fieldNames('locations')).toContain('offersPickup')
  })

  it('registers with the platform webhook route', () => {
    expect(
      getStripeWebhooks(payload.config).some(
        (registration) => registration.owner === 'store',
      ),
    ).toBe(true)
  })

  it('mounts the plugin payment endpoints but not the adapter webhook route', () => {
    const paths = (payload.config.endpoints ?? []).map(
      (endpoint) => endpoint.path,
    )
    expect(paths).toContain('/payments/stripe/initiate')
    expect(paths).toContain('/payments/stripe/confirm-order')
    expect(paths).not.toContain('/payments/stripe/webhooks')
    expect(paths).toContain('/payment/webhooks/stripe')
  })

  it('gives a visitor a cart held by its secret, and a member one of their own', async () => {
    const member = await createUser(['member'])
    const other = await createUser(['member'])
    const guest = (await payload.create({
      collection: 'carts',
      data: { items: [] } as never,
      overrideAccess: false,
    })) as { customer?: unknown; id: string; secret?: string }
    expect(guest.customer ?? null).toBeNull()
    expect(guest.secret).toMatch(/^[0-9a-f]{40}$/)
    // Held by its secret, and by nothing else.
    const read = (cartSecret: string) =>
      payload.find({
        collection: 'carts',
        context: { cartSecret },
        overrideAccess: false,
        where: { id: { equals: guest.id } },
      })
    expect((await read(guest.secret!)).totalDocs).toBe(1)
    expect((await read('not-it')).totalDocs).toBe(0)

    // A visitor cannot open a cart in a member's name: the name is set back.
    const named = (await payload.create({
      collection: 'carts',
      data: { customer: member.id, items: [] } as never,
      overrideAccess: false,
    })) as { customer?: unknown }
    expect(named.customer ?? null).toBeNull()
    // Nor a member in another's.
    const theirs = (await payload.create({
      collection: 'carts',
      data: { customer: other.id, items: [] } as never,
      overrideAccess: false,
      user: member as never,
    })) as { customer?: unknown }
    expect(theirs.customer ?? null).toBeNull()

    const cart = await payload.create({
      collection: 'carts',
      data: { customer: member.id, items: [] } as never,
      overrideAccess: false,
      user: member as never,
    })
    expect(cart.id).toBeDefined()
    const user = await payload.findByID({
      collection: 'users',
      id: member.id,
      depth: 1,
      overrideAccess: true,
    })
    expect(
      ((user as { cart?: { docs?: unknown[] } }).cart?.docs ?? []).length,
    ).toBe(1)

    // A member who signs in holding the visitor's secret takes the cart, as
    // the plugin's `onLogin` asks; without the secret it is out of reach.
    const actingAs = (who: User, cartSecret?: string) => ({
      context: cartSecret ? { cartSecret } : {},
      depth: 0,
      overrideAccess: false,
      user: who as never,
    })
    await expect(
      payload.update({
        collection: 'carts',
        data: { customer: other.id } as never,
        id: guest.id,
        ...actingAs(other),
      }),
    ).rejects.toThrow()
    const claimed = (await payload.update({
      collection: 'carts',
      data: { customer: other.id } as never,
      id: guest.id,
      ...actingAs(other, guest.secret),
    })) as { customer?: unknown }
    expect(claimed.customer).toBe(other.id)
    // Theirs from then on, the secret no longer needed.
    expect(
      (
        await payload.findByID({
          collection: 'carts',
          id: guest.id,
          ...actingAs(other),
        })
      ).id,
    ).toBe(guest.id)
  })

  it('survives the plugin decrementing a flat stock the product does not have', async () => {
    // The plugin's confirm-order endpoint runs this exact write after every
    // order; the flat `inventory` was replaced by per-location stock.
    const product = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        slug: `book-${stamp}`,
        title: `Book ${stamp}`,
        weight: 250,
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.db.updateOne({
        collection: 'products',
        data: { inventory: { $inc: -1 } } as never,
        id: product.id,
      }),
    ).resolves.toBeDefined()
    const after = await payload.findByID({
      collection: 'products',
      id: product.id,
      overrideAccess: true,
    })
    expect(after.title).toBe(`Book ${stamp}`)
    expect(
      (after as unknown as Record<string, unknown>).inventory,
    ).toBeUndefined()
  })

  it('finds a transaction by its Stripe intent or session through an index, and lets one intent pay one transaction', async () => {
    const { rows } = (await payload.db.drizzle.execute(
      `select indexdef from pg_indexes where tablename = 'transactions'`,
    )) as unknown as { rows: { indexdef: string }[] }
    const defs = rows.map((row) => row.indexdef)
    expect(defs).toContainEqual(
      expect.stringMatching(/UNIQUE INDEX .*\(stripe_payment_intent_i_d\)/),
    )
    expect(defs).toContainEqual(
      expect.stringMatching(/INDEX .*\(stripe_checkout_session_i_d\)/),
    )
    const paid = (intent: string) =>
      payload.create({
        collection: 'transactions',
        data: {
          amount: 1000,
          currency: 'USD',
          paymentMethod: 'stripe',
          status: 'pending',
          stripe: { paymentIntentID: intent },
        } as never,
        overrideAccess: true,
      })
    await paid(`pi_once_${stamp}`)
    await expect(paid(`pi_once_${stamp}`)).rejects.toThrow()
  })

  it('reads the catalog for the facet chosen, a category with all beneath it', async () => {
    const { createStoreServer } =
      await import('../../src/server/create-store-server')
    const { getCatalog } = createStoreServer(async () => payload)
    const create = (collection: string, data: Record<string, unknown>) =>
      payload.create({
        collection: collection as 'products',
        data: data as never,
        overrideAccess: true,
      })
    const books = await create('categories', {
      slug: `books-${stamp}`,
      title: `Books ${stamp}`,
    })
    const reference = await create('categories', {
      parent: books.id,
      slug: `reference-${stamp}`,
      title: `Reference ${stamp}`,
    })
    const apparel = await create('categories', {
      slug: `apparel-${stamp}`,
      title: `Apparel ${stamp}`,
    })
    const gifts = await create('product-collections', {
      slug: `gifts-${stamp}`,
      title: `Gifts ${stamp}`,
    })
    const product = (title: string, data: Record<string, unknown>) =>
      create('products', {
        _status: 'published',
        slug: title.toLowerCase(),
        title,
        weight: 100,
        ...data,
      })
    await product(`Daybook-${stamp}`, {
      categories: [reference.id],
      collections: [gifts.id],
    })
    await product(`Shawl-${stamp}`, { categories: [apparel.id] })
    // Searched for the run's own, past what other suites made.
    const titles = async (facet: { category?: string; collection?: string }) =>
      (await getCatalog({ ...facet, locale: 'en', search: stamp })).products
        .map((item) => item.title)
        .filter((title) => title.endsWith(`-${stamp}`))

    expect(await titles({ category: `books-${stamp}` })).toEqual([
      `Daybook-${stamp}`,
    ])
    expect(await titles({ category: `apparel-${stamp}` })).toEqual([
      `Shawl-${stamp}`,
    ])
    expect(await titles({ collection: `gifts-${stamp}` })).toEqual([
      `Daybook-${stamp}`,
    ])
    expect(await titles({ category: 'no-such-category' })).toEqual([
      `Daybook-${stamp}`,
      `Shawl-${stamp}`,
    ])
  })

  it('reads every variant of a card, so its from-price sees the cheapest', async () => {
    const { createStoreServer } =
      await import('../../src/server/create-store-server')
    const { getCatalog } = createStoreServer(async () => payload)
    const mark = `many-${stamp}`
    const product = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        title: `Shirt ${mark}`,
        weight: 100,
      } as never,
      overrideAccess: true,
    })
    const type = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `size-${mark}` } as never,
      overrideAccess: true,
    })
    for (let index = 0; index < 11; index++) {
      const option = await payload.create({
        collection: 'variantOptions',
        data: {
          label: `Size ${index}`,
          value: `size-${index}-${mark}`,
          variantType: type.id,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'variants',
        data: {
          _status: 'published',
          options: [option.id],
          priceInUSD: 2000 - index * 100,
          priceInUSDEnabled: true,
          product: product.id,
          sku: `SHIRT-${index}-${mark}`,
        } as never,
        overrideAccess: true,
      })
    }
    const [card] = (await getCatalog({ locale: 'en', search: mark })).products
    const variants = (card as { variants?: { docs?: unknown[] } }).variants
    expect(variants?.docs).toHaveLength(11)
  })

  it('pages the catalog past one page, searches its titles, and lets no product go missing', async () => {
    const { CATALOG_PAGE_SIZE, createStoreServer } =
      await import('../../src/server/create-store-server')
    const { getCatalog } = createStoreServer(async () => payload)
    const shelf = await payload.create({
      collection: 'categories',
      data: { slug: `shelf-${stamp}`, title: `Shelf ${stamp}` } as never,
      overrideAccess: true,
    })
    const count = CATALOG_PAGE_SIZE + 6
    for (let index = 0; index < count; index++) {
      await payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          categories: [shelf.id],
          title: `${index % 2 ? 'Candle' : 'Notebook'} ${String(index).padStart(2, '0')} ${stamp}`,
          weight: 100,
        } as never,
        overrideAccess: true,
      })
    }
    const facet = { category: `shelf-${stamp}`, locale: 'en' }
    const first = await getCatalog(facet)
    expect(first).toMatchObject({
      page: 1,
      totalPages: 2,
      totalProducts: count,
    })
    expect(first.products).toHaveLength(CATALOG_PAGE_SIZE)
    const second = await getCatalog({ ...facet, page: '2' })
    expect(second.products).toHaveLength(6)
    const seen = new Set(
      [...first.products, ...second.products].map((item) => item.id),
    )
    expect(seen.size).toBe(count)
    // A page past the last is the last.
    expect((await getCatalog({ ...facet, page: 9 })).page).toBe(2)

    const candles = await getCatalog({ ...facet, search: `  candle  ${stamp}` })
    expect(candles.totalProducts).toBe(count / 2)
    expect(candles.search).toBe(`candle ${stamp}`)
    expect(candles.products.every((item) => /^Candle/.test(item.title))).toBe(
      true,
    )
  })

  it('keeps a compare-at price on a product, a whole amount', async () => {
    const product = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        compareAtPrice: 3000,
        priceInUSD: 2400,
        priceInUSDEnabled: true,
        title: `Sale ${stamp}`,
        weight: 100,
      } as never,
      overrideAccess: true,
    })
    expect(product.compareAtPrice).toBe(3000)
    await expect(
      payload.update({
        collection: 'products',
        data: { compareAtPrice: 29.5 } as never,
        id: product.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
  })

  it('shows every variant of a product, past the join’s first ten', async () => {
    const { createStoreServer } =
      await import('../../src/server/create-store-server')
    const { getProductBySlug } = createStoreServer(async () => payload)
    const size = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `fit-${stamp}` } as never,
      overrideAccess: true,
    })
    const shirt = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        slug: `many-${stamp}`,
        title: `Many ${stamp}`,
        variantTypes: [size.id],
        weight: 200,
      } as never,
      overrideAccess: true,
    })
    for (let index = 0; index < 12; index++) {
      const option = await payload.create({
        collection: 'variantOptions',
        data: {
          label: `Size ${index}`,
          value: `fit-${index}-${stamp}`,
          variantType: size.id,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'variants',
        data: {
          _status: 'published',
          options: [option.id],
          priceInUSD: 1000 + index,
          priceInUSDEnabled: true,
          product: shirt.id,
        } as never,
        overrideAccess: true,
      })
    }
    const page = await getProductBySlug({ locale: 'en', slug: `many-${stamp}` })
    expect(page?.variants?.docs).toHaveLength(12)
  })
})

describe('a price', () => {
  it('is a whole number of cents, not below zero, on a product and a variant', async () => {
    const product = (price: number) =>
      payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          priceInUSD: price,
          priceInUSDEnabled: true,
          title: `Priced ${crypto.randomUUID()}`,
          weight: 100,
        } as never,
        overrideAccess: true,
      })
    await expect(product(19.99)).rejects.toThrow()
    await expect(product(-500)).rejects.toThrow()
    await expect(product(1999)).resolves.toBeDefined()
  })

  it('off a fixed coupon is a whole number of cents too', async () => {
    const coupon = (value: number) =>
      payload.create({
        collection: 'coupons',
        data: {
          code: `WHOLE-${crypto.randomUUID().slice(0, 8)}`,
          kind: 'fixed',
          value,
        } as never,
        overrideAccess: true,
      })
    await expect(coupon(9.99)).rejects.toThrow()
    await expect(coupon(999)).resolves.toBeDefined()
  })
})

describe('who reaches the store', () => {
  it('keeps the saved versions of products and variants from a visitor', async () => {
    for (const collection of ['products', 'variants'] as const) {
      await expect(
        payload.findVersions({ collection, overrideAccess: false }),
        collection,
      ).rejects.toThrow(/not allowed/)
    }
  })

  const account = async (name: string, roles: string[] = []): Promise<User> =>
    (await payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}@example.test`,
        grants: roles.map((role) => ({ note: 'test', role })),
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as User
  const product = (title: string, more: Record<string, unknown> = {}) => ({
    _status: 'draft',
    priceInUSD: 1200,
    priceInUSDEnabled: true,
    slug: `${title}-${stamp}`.toLowerCase(),
    title: `${title} ${stamp}`,
    weight: 200,
    ...more,
  })
  const actingAs = (user: unknown) => ({
    overrideAccess: false as const,
    user: user as never,
  })

  it('lets the merchandiser keep the catalog, and the inventory manager the counts and nothing else', async () => {
    const merchandiser = await account('merch', ['store:merchandiser'])
    const inventoryManager = await account('stock', ['store:inventory-manager'])
    const author = await account('store-author', ['content:author'])
    const shelf = await payload.create({
      collection: 'locations',
      data: {
        name: `Shelf ${stamp}`,
        offersPickup: true,
        slug: `shelf-${stamp}`,
      } as never,
      overrideAccess: true,
    })

    const made = await payload.create({
      collection: 'products',
      data: product('Draft') as never,
      draft: true,
      ...actingAs(merchandiser),
    })
    // The product taxonomy is the catalog's too; a content author, who
    // kept it while it sat in the content module, no longer does.
    const category = await payload.create({
      collection: 'categories',
      data: { title: `Books ${stamp}` } as never,
      ...actingAs(merchandiser),
    })
    expect(category.slug).toBeTruthy()
    await expect(
      payload.create({
        collection: 'categories',
        data: { title: `Refused ${stamp}` } as never,
        ...actingAs(author),
      }),
    ).rejects.toThrow(/not allowed/)

    for (const user of [inventoryManager, author]) {
      await expect(
        payload.create({
          collection: 'products',
          data: product(`Refused-${user.id}`) as never,
          draft: true,
          ...actingAs(user),
        }),
      ).rejects.toThrow(/not allowed/)
    }

    // The counts are the inventory manager's; the title, the price (in the
    // plugin's unnamed prices group) and the status are not, and the save
    // goes through without them.
    await payload.update({
      collection: 'products',
      id: made.id,
      data: {
        _status: 'published',
        inventoryByLocation: [{ location: shelf.id, quantity: 7 }],
        priceInUSD: 1,
        title: 'Renamed by the inventory manager',
      } as never,
      ...actingAs(inventoryManager),
    })
    const after = (await payload.findByID({
      collection: 'products',
      id: made.id,
      depth: 0,
      draft: true,
      overrideAccess: true,
    })) as unknown as {
      _status: string
      inventoryByLocation: { quantity: number }[]
      priceInUSD: number
      title: string
    }
    expect(after.inventoryByLocation?.[0]?.quantity).toBe(7)
    expect(after.priceInUSD).toBe(1200)
    expect(after.title).toBe(`Draft ${stamp}`)
    expect(after._status).toBe('draft')

    // A draft is read by whoever keeps the catalog or the counts, and by
    // nobody whose job is elsewhere.
    const drafts = (user: unknown) =>
      payload.find({
        collection: 'products',
        draft: true,
        where: { id: { equals: made.id } },
        ...actingAs(user),
      })
    expect((await drafts(inventoryManager)).totalDocs).toBe(1)
    expect((await drafts(author)).totalDocs).toBe(0)

    await expect(
      payload.update({
        collection: 'products',
        id: made.id,
        data: { title: 'An author’s' } as never,
        ...actingAs(author),
      }),
    ).rejects.toThrow(/not allowed/)

    // A product collection was a content author's to make; it is the
    // catalog's.
    await expect(
      payload.create({
        collection: 'product-collections',
        data: { slug: `authors-${stamp}`, title: 'An author’s' } as never,
        ...actingAs(author),
      }),
    ).rejects.toThrow(/not allowed/)
    await payload.create({
      collection: 'product-collections',
      data: { slug: `merch-${stamp}`, title: 'The merchandiser’s' } as never,
      ...actingAs(merchandiser),
    })
  })

  it('keeps coupons to the administrator, and orders from the merchandiser', async () => {
    const administrator = await account('store-admin', ['store:administrator'])
    const merchandiser = await account('merch-two', ['store:merchandiser'])
    const fulfillment = await account('fulfill', ['store:fulfillment'])

    for (const user of [merchandiser, fulfillment]) {
      await expect(
        payload.find({ collection: 'coupons', ...actingAs(user) }),
      ).rejects.toThrow(/not allowed/)
    }
    await payload.find({ collection: 'coupons', ...actingAs(administrator) })

    // Nobody's orders for the merchandiser; every order for fulfillment; a
    // member, their own.
    const orders = (user: unknown) =>
      payload.find({ collection: 'orders', limit: 1, ...actingAs(user) })
    expect(await orders(merchandiser)).toMatchObject({ totalDocs: 0 })
    await orders(fulfillment)
    await expect(
      payload.find({ collection: 'transactions', ...actingAs(merchandiser) }),
    ).rejects.toThrow(/not allowed/)
    await payload.find({ collection: 'transactions', ...actingAs(fulfillment) })
  })

  it('shows who created or changed a category or a product collection to staff alone', async () => {
    // Signed in: Payload stamps the user of the request's auth collection.
    const merchandiser = {
      ...(await account('stamps-merch', ['store:merchandiser'])),
      collection: 'users',
    }
    const member = await account('stamps-member')
    const by = { relationTo: 'users', value: merchandiser.id }
    for (const collection of ['categories', 'product-collections'] as const) {
      const made = await payload.create({
        collection,
        data: { slug: `stamped-${stamp}`, title: `Stamped ${stamp}` } as never,
        overrideAccess: true,
        user: merchandiser as never,
      })
      const read = async (user?: unknown) => {
        const doc = (await payload.findByID({
          collection,
          depth: 0,
          id: made.id,
          overrideAccess: false,
          user: user as never,
        })) as unknown as Record<string, unknown>
        return { createdBy: doc.createdBy, updatedBy: doc.updatedBy }
      }
      const none = { createdBy: undefined, updatedBy: undefined }
      expect(await read()).toEqual(none)
      expect(await read(member)).toEqual(none)
      expect(await read(merchandiser)).toEqual({ createdBy: by, updatedBy: by })
    }
  })
})

describe('a checkout nobody finished', () => {
  it('is deleted once the site’s days have passed, unless it was paid', async () => {
    const { createPayloadRequest } = await import('payload')
    const { deleteAbandonedCheckouts } =
      await import('../../src/jobs/abandoned-checkouts')
    const attempt = async (status: string) =>
      (await payload.create({
        collection: 'transactions',
        data: {
          amount: 1200,
          currency: 'USD',
          customerEmail: `abandoned-${status}@example.org`,
          status,
        } as never,
        overrideAccess: true,
      })) as { id: number | string }
    const abandoned = await attempt('pending')
    const paid = await attempt('succeeded')
    const reopened = await attempt('pending')
    const req = await createPayloadRequest({ payload })
    const exists = async (id: number | string) =>
      (
        await payload.count({
          collection: 'transactions',
          overrideAccess: true,
          where: { id: { equals: id } },
        })
      ).totalDocs === 1

    await deleteAbandonedCheckouts(req)
    expect(await exists(abandoned.id)).toBe(true)

    // Left 31 days ago; other suites' checkouts in this database are new.
    const started = new Date(Date.now() - 31 * 86_400_000).toISOString()
    for (const { id } of [abandoned, paid]) {
      await payload.db.updateOne({
        collection: 'transactions',
        data: { createdAt: started, updatedAt: started },
        id,
      })
    }
    // Started as long ago, and opened again on Stripe's page today.
    await payload.db.updateOne({
      collection: 'transactions',
      data: { createdAt: started, updatedAt: new Date().toISOString() },
      id: reopened.id,
    })
    await deleteAbandonedCheckouts(req)
    expect(await exists(abandoned.id)).toBe(false)
    expect(await exists(paid.id)).toBe(true)
    expect(await exists(reopened.id)).toBe(true)
  })

  it('takes a cart left as long with it, unless a checkout of it is still open', async () => {
    const { createPayloadRequest } = await import('payload')
    const { deleteAbandonedCheckouts } =
      await import('../../src/jobs/abandoned-checkouts')
    const cart = async () =>
      (await payload.create({
        collection: 'carts',
        data: { items: [] } as never,
        overrideAccess: true,
      })) as { id: number | string }
    const left = await cart()
    const checkingOut = await cart()
    const fresh = await cart()
    await payload.create({
      collection: 'transactions',
      data: {
        amount: 1200,
        cart: checkingOut.id,
        currency: 'USD',
        status: 'pending',
      } as never,
      overrideAccess: true,
    })
    const long = new Date(Date.now() - 31 * 86_400_000).toISOString()
    for (const { id } of [left, checkingOut]) {
      await payload.db.updateOne({
        collection: 'carts',
        data: { updatedAt: long },
        id,
      })
    }
    await deleteAbandonedCheckouts(await createPayloadRequest({ payload }))
    const exists = async (id: number | string) =>
      (
        await payload.count({
          collection: 'carts',
          overrideAccess: true,
          where: { id: { equals: id } },
        })
      ).totalDocs === 1
    expect(await exists(left.id)).toBe(false)
    expect(await exists(checkingOut.id)).toBe(true)
    expect(await exists(fresh.id)).toBe(true)
  })
})

describe('a product on a cached page', () => {
  it('purges the address it leaves when a draft moves its slug and is published', async () => {
    const { getStoreOptions } = await import('../../src/options')
    const options = getStoreOptions(payload) as {
      revalidate?: { path: (path: string) => void; tag: (tag: string) => void }
    }
    const before = options.revalidate
    const paths: string[] = []
    options.revalidate = { path: (path) => paths.push(path), tag: () => {} }
    try {
      const lantern = await payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          priceInUSD: 1500,
          priceInUSDEnabled: true,
          slug: `lantern-${stamp}`,
          title: `Lantern ${stamp}`,
          weight: 400,
        } as never,
        overrideAccess: true,
      })
      // The new slug is saved as a draft first: the live page stays put.
      await payload.update({
        collection: 'products',
        data: { slug: `brass-lantern-${stamp}` } as never,
        draft: true,
        id: lantern.id,
        overrideAccess: true,
      })
      paths.length = 0
      await payload.update({
        collection: 'products',
        data: { _status: 'published' } as never,
        id: lantern.id,
        overrideAccess: true,
      })
      expect(paths).toContain(`/en/store/products/lantern-${stamp}`)
      expect(paths).toContain(`/en/store/products/brass-lantern-${stamp}`)
    } finally {
      options.revalidate = before
    }
  })
})
