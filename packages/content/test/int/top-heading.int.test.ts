import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Field, type Payload } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import config from '../../dev/payload.config'

/**
 * The top-level heading in the text of a page, a post and a form. Only a
 * page's hero offers it, where it is the page's main heading. One stored
 * anywhere else is read as the second level, and its document can be saved.
 */

const stamp = Date.now().toString(36)
const MARK = `Stored ${stamp}`

let payload: Payload

const text = (value: string) => ({ text: value, type: 'text', version: 1 })
const heading = (tag: string, value: string) => ({
  children: [text(value)],
  direction: null,
  format: '',
  indent: 0,
  tag,
  type: 'heading',
  version: 1,
})
const root = (...children: object[]) => ({
  root: {
    children,
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})
const stored = root(heading('h2', MARK), heading('h3', 'Third'))

/** Returns every heading's tag in `value`, its blocks' included. */
const tagsIn = (value: unknown): string[] =>
  [...JSON.stringify(value).matchAll(/"tag":\s*"(h\d)"/g)].map(
    ([, tag]) => tag!,
  )

/** The JSON columns that hold this run's text: `[table, column]`. */
const columns = async () => {
  const { rows } = await payload.db.drizzle.execute(
    sql`select table_name, column_name from information_schema.columns
        where table_schema = 'public' and data_type = 'jsonb'`,
  )
  return rows as { column_name: string; table_name: string }[]
}

/**
 * Turns this run's second-level headings into top-level ones in the stored
 * rows, as an editor that offered them saved them.
 */
const storeTopHeadings = async () => {
  for (const { column_name, table_name } of await columns()) {
    const [table, column] = [
      sql.identifier(table_name),
      sql.identifier(column_name),
    ]
    await payload.db.drizzle.execute(
      sql`update ${table} set ${column} =
            replace(${column}::text, '"tag": "h2"', '"tag": "h1"')::jsonb
          where ${column}::text like ${`%${MARK}%`}`,
    )
  }
}

/** Returns how many stored texts of this run hold a top-level heading. */
const countStored = async () => {
  let count = 0
  for (const { column_name, table_name } of await columns()) {
    const { rows } = await payload.db.drizzle.execute(
      sql`select count(*)::int as n from ${sql.identifier(table_name)}
          where ${sql.identifier(column_name)}::text like ${`%${MARK}%`}
            and ${sql.identifier(column_name)}::text like '%"tag": "h1"%'`,
    )
    count += (rows[0] as { n: number }).n
  }
  return count
}

const ids = { form: '', page: '', post: '' }

beforeAll(async () => {
  payload = await getPayload({ config })
  const create = async (collection: string, data: object) =>
    String(
      (
        await payload.create({
          collection: collection as 'pages',
          data: data as never,
          overrideAccess: true,
        })
      ).id,
    )
  ids.form = await create('forms', {
    confirmationMessage: stored,
    confirmationType: 'message',
    fields: [],
    title: `Form ${stamp}`,
  })
  ids.page = await create('pages', {
    _status: 'published',
    hero: { richText: stored, type: 'lowImpact' },
    layout: [
      { blockType: 'cta', richText: stored },
      {
        blockType: 'formBlock',
        enableIntro: true,
        form: ids.form,
        introContent: stored,
      },
    ],
    title: `Page ${stamp}`,
  })
  ids.post = await create('posts', {
    _status: 'published',
    content: stored,
    title: `Post ${stamp}`,
  })
  await storeTopHeadings()
})

afterAll(async () => {
  await payload.db.destroy?.()
})

type Offered = {
  editorConfig?: {
    resolvedFeatureMap?: Map<
      string,
      { sanitizedServerFeatureProps?: { enabledHeadingSizes?: string[] } }
    >
  }
}

/** Returns the rich texts under `fields` that name the top level themselves. */
const offeringTop = (fields: Field[], at: string): string[] =>
  fields.flatMap((field) => {
    const here = fieldAffectsData(field) ? `${at}.${field.name}` : at
    const own =
      field.type === 'richText'
        ? (field.editor as Offered).editorConfig?.resolvedFeatureMap?.get(
            'heading',
          )?.sanitizedServerFeatureProps?.enabledHeadingSizes
        : undefined
    return [
      ...(own?.includes('h1') ? [here] : []),
      ...(fieldHasSubFields(field) ? offeringTop(field.fields, here) : []),
      ...(field.type === 'tabs'
        ? field.tabs.flatMap((tab) => offeringTop(tab.fields, here))
        : []),
      ...(field.type === 'blocks'
        ? field.blocks.flatMap((block) =>
            typeof block === 'string'
              ? []
              : offeringTop(block.fields, `${here}[${block.slug}]`),
          )
        : []),
    ]
  })

describe('the top-level heading', () => {
  it('is offered in a page’s hero, and in no other text', () => {
    const { blocks = [], collections } = payload.config
    expect([
      ...collections.flatMap(({ fields, slug }) => offeringTop(fields, slug)),
      ...blocks.flatMap(({ fields, slug }) => offeringTop(fields, slug)),
    ]).toEqual(['pages.hero.richText'])
  })

  it.each([
    // Its hero keeps it; its call to action and its form block's intro do not.
    ['pages', 'page', ['h1', 'h3', 'h2', 'h3', 'h2', 'h3']],
    ['posts', 'post', ['h2', 'h3']],
    ['forms', 'form', ['h2', 'h3']],
  ] as const)(
    'stored in %s is read as the second level below the hero, and stays as it was stored',
    async (collection, key, tags) => {
      const before = await countStored()
      expect(before).toBeGreaterThan(0)
      const doc = await payload.findByID({
        collection,
        depth: 0,
        id: ids[key],
        overrideAccess: true,
      })
      expect(tagsIn(doc)).toEqual(tags)
      expect(await countStored()).toBe(before)
    },
  )

  it.each([
    ['pages', 'page'],
    ['posts', 'post'],
    ['forms', 'form'],
  ] as const)(
    'stored in %s does not stop a save of something else',
    async (collection, key) => {
      const title = `Renamed ${key} ${stamp}`
      const saved = await payload.update({
        collection,
        data: { title } as never,
        id: ids[key],
        overrideAccess: true,
      })
      expect(saved).toMatchObject({ title })
    },
  )

  it('stored in an older version does not stop its restore', async () => {
    const { docs } = await payload.findVersions({
      collection: 'pages',
      limit: 1,
      overrideAccess: true,
      sort: 'createdAt',
      where: { parent: { equals: ids.page } },
    })
    const restored = await payload.restoreVersion({
      collection: 'pages',
      id: docs[0]!.id,
      overrideAccess: true,
    })
    expect(restored).toMatchObject({ title: `Page ${stamp}` })
  })
})
