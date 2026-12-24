import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentRegistry } from '../../src/registry'
import { createHeaderWidgets } from '../../src/server/header-widgets'

/**
 * The header's panels on the content module's own config: a panel's layout
 * is one of the presets and its counts are the preset's, checked on save;
 * the listing block is offered in the panel's widget slot; and a query
 * widget's items are read on the server before the header is handed over.
 */

let payload: Payload
const stamp = Date.now().toString(36)

const row = (label: string) => ({
  description: 'One line.',
  link: { type: 'custom', label, url: `/${label.toLowerCase()}` },
})

const group = (label: string, rows: number) => ({
  items: Array.from({ length: rows }, (_, at) => row(`${label} ${at + 1}`)),
  label,
})

const saveHeader = (panel: Record<string, unknown>) =>
  payload.updateGlobal({
    slug: 'header',
    data: {
      navItems: [{ label: `Item ${stamp}`, panel }],
    } as never,
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.updateGlobal({
    slug: 'header',
    data: { navItems: [] } as never,
    overrideAccess: true,
  })
  await payload.db.destroy?.()
})

describe('a panel’s layout', () => {
  it('offers the listing block in the widget slot', () => {
    const { blocks } = getContentRegistry(payload)
    expect(blocks.sets.get('panel')).toEqual(['navPromo', 'listing'])
  })

  it('takes the counts its preset lays out, and refuses the rest', async () => {
    await expect(
      saveHeader({ layout: 'tiles', groups: [group('A', 3)] }),
    ).resolves.toBeDefined()
    await expect(
      saveHeader({ layout: 'tiles', groups: [group('A', 3), group('B', 2)] }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      saveHeader({ layout: 'tiles', groups: [group('A', 5)] }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      saveHeader({
        layout: 'links',
        groups: [group('A', 2), group('B', 2), group('C', 2), group('D', 2)],
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      saveHeader({ layout: 'feature', groups: [group('A', 2)] }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      saveHeader({
        groups: [group('A', 2)],
        layout: 'links',
        widget: [{ blockType: 'navPromo', heading: 'No' }],
      }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      saveHeader({ layout: 'nobody', groups: [group('A', 2)] }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('reads a listing widget’s items on the server, at most four, with its collection’s label', async () => {
    for (const at of [1, 2, 3, 4, 5]) {
      await payload.create({
        collection: 'biographies',
        data: { _status: 'published', name: `Widget ${stamp} ${at}` } as never,
        overrideAccess: true,
      })
    }
    await saveHeader({
      groups: [group('A', 2)],
      layout: 'feature',
      widget: [
        {
          blockType: 'listing',
          collection: 'biographies',
          limit: 10,
          sort: 'title',
          populateBy: 'collection',
          view: 'list',
        },
      ],
    })
    const header = await payload.findGlobal({
      slug: 'header',
      depth: 1,
      overrideAccess: true,
    })
    const { resolveWidgets } = createHeaderWidgets(async () => payload)
    const resolved = await resolveWidgets(header, 'en')
    const widget = resolved.navItems?.[0]?.panel?.widget?.[0] as unknown as {
      items: { title: string }[]
      label?: string
    }
    expect(widget.items).toHaveLength(4)
    expect(widget.label).toBe('content.listing.groups.biographies')
  })

  it('reads at most four of a listing widget’s selection', async () => {
    const chosen = []
    for (const at of [1, 2, 3, 4, 5]) {
      chosen.push(
        await payload.create({
          collection: 'biographies',
          data: {
            _status: 'published',
            name: `Chosen ${stamp} ${at}`,
          } as never,
          overrideAccess: true,
        }),
      )
    }
    await saveHeader({
      groups: [group('A', 2)],
      layout: 'feature',
      widget: [
        {
          blockType: 'listing',
          populateBy: 'selection',
          selectedDocs: chosen.map(({ id }) => ({
            relationTo: 'biographies',
            value: id,
          })),
          view: 'list',
        },
      ],
    })
    const header = await payload.findGlobal({
      slug: 'header',
      depth: 1,
      overrideAccess: true,
    })
    const { resolveWidgets } = createHeaderWidgets(async () => payload)
    const resolved = await resolveWidgets(header, 'en')
    const widget = resolved.navItems?.[0]?.panel?.widget?.[0] as unknown as {
      items: { title: string }[]
    }
    expect(widget.items.map((item) => item.title)).toEqual(
      chosen.slice(0, 4).map(({ name }) => name),
    )
  })
})
