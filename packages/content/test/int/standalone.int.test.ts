import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type CollectionConfig,
  type Payload,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { applyCollectionOverride } from '@pravahaone/shared/payload'

import config from '../../dev/standalone.config'
import { deleteExpiredSubmissions } from '../../src/forms/routing'
import { getContentOptions } from '../../src/options'
import { CONTENT_REGISTRY_KEY } from '../../src/registry'
import { CONTENT_SLUGS } from '../../src/slugs'

/**
 * The plugin alone, without `content()`'s closing plugin: it installs its collections and globals with its own blocks,
 * under the site's slugs, answers writes by the fallback predicate, carries
 * the options it was given, and keeps no registry. Every slug this site gives is its own, so a read that went past
 * the map would find no collection.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** The site's names, as its config gives them. */
const slugs = () => getContentOptions(payload).slugMap

const text = (value: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text: value, version: 1 }],
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
})

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const collection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

describe('contentPlugin() alone', () => {
  it('boots with no registry of the module’s on the config', () => {
    expect(payload.config.custom?.[CONTENT_REGISTRY_KEY]).toBeUndefined()
  })

  it('installs every collection and global under the app’s names, and none under the module’s', () => {
    const installed = payload.collections as Record<string, unknown>
    const globals = payload.globals.config.map(({ slug }) => slug)
    const { footer, header, ...collections } = slugs()
    for (const [key, slug] of Object.entries(collections)) {
      expect(slug).not.toBe(CONTENT_SLUGS[key as keyof typeof CONTENT_SLUGS])
      expect(installed[slug]).toBeDefined()
      expect(
        installed[CONTENT_SLUGS[key as keyof typeof collections]],
      ).toBeUndefined()
    }
    expect(globals).toEqual(expect.arrayContaining([header, footer]))
    expect(globals).not.toContain(CONTENT_SLUGS.header)
    expect(globals).not.toContain(CONTENT_SLUGS.footer)
  })

  it('walls an album to everyone or anyone signed in, the app having named no audience', () => {
    const access = collection(slugs().albums).fields.find(
      (field) => fieldAffectsData(field) && field.name === 'access',
    ) as { admin?: { components?: { Field?: { clientProps?: unknown } } } }
    const props = access.admin?.components?.Field?.clientProps as {
      options: Record<string, { value: string }[]>
    }
    expect(props.options['']!.map(({ value }) => value)).toEqual([
      'public',
      'member',
    ])
  })

  it('offers its own blocks where the module’s sets are not kept', () => {
    const layout = payload.collections[
      slugs().pages as 'pages'
    ]!.config.flattenedFields.find((field) => field.name === 'layout')
    // Payload inlines a set's blocks into the sanitized field, by slug.
    const getSlug = (block: { slug: string } | string): string =>
      typeof block === 'string' ? block : block.slug
    const offered = layout?.type === 'blocks' ? layout.blocks.map(getSlug) : []
    expect(offered).toEqual(
      expect.arrayContaining(['cta', 'content', 'mediaBlock', 'formBlock']),
    )
    expect(payload.config.blocks.map(({ slug }) => slug)).toEqual(
      expect.arrayContaining(['cta', 'quote', 'navPromo']),
    )
    // The listing block is the registry's: it lists what the modules registered.
    expect(payload.config.blocks.some(({ slug }) => slug === 'listing')).toBe(
      false,
    )
  })

  it('holds the options it was given, with defaults for the rest', () => {
    const options = getContentOptions(payload)
    expect(options.preview.secret).toBe('standalone-preview')
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.managePages(asking({ id: 1 }))).toBe(true)
    expect(options.access.managePages(asking(null))).toBe(false)
  })

  it('installs the records under the app’s slugs, overridden the way an app would', () => {
    const installed = payload.collections as Record<string, unknown>
    expect(installed.sites).toBeDefined()
    expect(installed.places).toBeUndefined()
    const sites = collection('sites')
    expect(sites.admin?.group).toBe('Standalone')
    // The override merges: the plugin's own admin settings survive it.
    expect(sites.admin?.useAsTitle).toBe('name')
    expect(
      sites.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'appField',
      ),
    ).toBe(true)
  })

  it('names the app’s biographies wherever a field or a block points at them', () => {
    const findRelation = (fields: CollectionConfig['fields'], name: string) =>
      fields.find((field) => fieldAffectsData(field) && field.name === name) as
        | { relationTo?: unknown }
        | undefined
    expect(
      findRelation(collection(slugs().posts).fields, 'byline')?.relationTo,
    ).toBe('people')
    const quote = (payload.config.blocks ?? []).find(
      ({ slug }) => slug === 'quote',
    )
    const row = quote?.fields.find((field) => field.type === 'row') as
      | { fields: CollectionConfig['fields'] }
      | undefined
    expect(findRelation(row?.fields ?? [], 'source')?.relationTo).toBe('people')
  })

  it('lets a signed-in user write and refuses a visitor, by the fallback predicate', async () => {
    const write = collection(slugs().pages).access?.create
    expect(write).toBeDefined()
    const req = (user: unknown) =>
      ({ payload, user }) as unknown as Parameters<
        NonNullable<typeof write>
      >[0]['req']
    expect(
      await write!({ req: req({ id: 'someone' }), slug: slugs().pages }),
    ).toBe(true)
    expect(await write!({ req: req(null), slug: slugs().pages })).toBe(false)
  })
})

/** A layout of one column of text, the least a page is saved with. */
const oneColumn = (body: string) =>
  [
    { blockType: 'content', columns: [{ richText: text(body), size: 'full' }] },
  ] as never

describe('the module’s reads, under the app’s slugs', () => {
  it('refuses a page beneath the home page, reading the parent from the app’s pages', async () => {
    const pages = slugs().pages as 'pages'
    const found = await payload.find({
      collection: pages,
      limit: 1,
      overrideAccess: true,
      where: { slug: { equals: 'home' }, parent: { exists: false } },
    })
    const home =
      found.docs[0] ??
      (await payload.create({
        collection: pages,
        data: {
          hero: { type: 'none' },
          layout: oneColumn('A page.'),
          slug: 'home',
          title: 'Home',
        },
        overrideAccess: true,
      }))
    await expect(
      payload.create({
        collection: pages,
        data: {
          hero: { type: 'none' },
          layout: oneColumn('A page.'),
          parent: home.id,
          slug: `beneath-${stamp}`,
          title: 'Beneath',
        },
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      data: {
        collection: pages,
        errors: [
          {
            message: expect.stringMatching(/takes no pages beneath it/),
            path: 'parent',
          },
        ],
      },
    })
  })

  it('refuses a second terms document, looked for in the app’s legal documents', async () => {
    const legal = slugs().legalDocuments as 'legal-documents'
    const terms = (slug: string) =>
      payload.create({
        collection: legal,
        data: {
          body: text('The terms.'),
          effectiveDate: new Date().toISOString(),
          slug,
          title: 'Terms',
          type: 'terms',
          version: stamp,
        } as never,
        overrideAccess: true,
      })
    const existing = await payload.count({
      collection: legal,
      overrideAccess: true,
      where: { type: { equals: 'terms' } },
    })
    if (existing.totalDocs === 0) await terms(`terms-${stamp}`)
    await expect(terms(`terms-again-${stamp}`)).rejects.toThrow()
  })

  it('files a post’s tags and byline in the app’s collections', async () => {
    const tag = await payload.create({
      collection: slugs().tags as 'tags',
      data: { slug: `subject-${stamp}`, title: `Subject ${stamp}` },
      overrideAccess: true,
    })
    const person = await payload.create({
      collection: slugs().biographies as 'biographies',
      data: { name: `Person ${stamp}` } as never,
      overrideAccess: true,
    })
    const story = await payload.create({
      collection: slugs().posts as 'posts',
      data: {
        byline: [person.id],
        content: text('A story.'),
        slug: `story-${stamp}`,
        title: `Story ${stamp}`,
        tags: [tag.id],
      } as never,
      overrideAccess: true,
    })
    const read = await payload.findByID({
      collection: slugs().posts as 'posts',
      depth: 1,
      id: story.id,
      overrideAccess: true,
    })
    expect(read.path).toBe(`articles/story-${stamp}`)
    expect(
      read.tags?.map((each) => (each as { title?: string }).title),
    ).toEqual([`Subject ${stamp}`])
    expect(
      read.byline?.map((each) => (each as { name?: string }).name),
    ).toEqual([`Person ${stamp}`])
  })

  it('takes the app’s field and hook on the posts beside its own', async () => {
    const names = (
      collection(slugs().posts) as unknown as {
        flattenedFields: { name: string }[]
      }
    ).flattenedFields.map((field) => field.name)
    expect(names).toEqual(
      expect.arrayContaining(['reviewedBy', 'title', 'kind', 'path', 'byline']),
    )
    const story = await payload.create({
      collection: slugs().posts as 'posts',
      data: {
        content: text('Reviewed.'),
        reviewedBy: '  Editorial board ',
        slug: `reviewed-${stamp}`,
        title: `Reviewed ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    // The site's hook trimmed it, and the plugin's still stored the path.
    expect((story as { reviewedBy?: string }).reviewedBy).toBe(
      'Editorial board',
    )
    expect(story.path).toBe(`articles/reviewed-${stamp}`)
    // The slug is the `slugMap` option's, never an override's.
    await expect(
      applyCollectionOverride(
        'content',
        { slug: 'tags', fields: [] },
        ({ defaultCollection }) => ({
          ...defaultCollection,
          slug: 'labels',
        }),
      ),
    ).rejects.toThrow(/renames it "labels"/)
  })

  it('routes and expires a submission by the form it reads from the app’s forms', async () => {
    const form = await payload.create({
      collection: slugs().forms as 'forms',
      data: {
        confirmationMessage: text('Thank you.'),
        confirmationType: 'message',
        fields: [{ blockType: 'text', label: 'Your name', name: 'name' }],
        keepFor: '30',
        routes: [],
        submitButtonLabel: 'Send',
        title: `Inquiry ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const submission = await payload.create({
      collection: slugs().formSubmissions as 'form-submissions',
      data: {
        form: form.id,
        submissionData: [{ field: 'name', value: 'A Visitor' }],
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    const later = new Date(Date.now() + 31 * 86_400_000)
    expect(await deleteExpiredSubmissions(req, later)).toBeGreaterThanOrEqual(1)
    const left = await payload.count({
      collection: slugs().formSubmissions as 'form-submissions',
      overrideAccess: true,
      where: { id: { equals: submission.id } },
    })
    expect(left.totalDocs).toBe(0)
  })

  it('points the app’s links, uploads and photos at the app’s collections', () => {
    // Every `relationTo` beneath a config, at any depth.
    const relationsIn = (
      value: unknown,
      seen = new Set<unknown>(),
    ): string[] => {
      if (!value || typeof value !== 'object' || seen.has(value)) return []
      seen.add(value)
      return Object.entries(value).flatMap(([key, inner]) =>
        key === 'relationTo'
          ? [inner].flat().filter((slug) => typeof slug === 'string')
          : relationsIn(inner, seen),
      )
    }
    const post = relationsIn(collection(slugs().posts).fields)
    expect(post).toEqual(
      expect.arrayContaining([slugs().media, slugs().tags, slugs().posts]),
    )
    expect(relationsIn(collection(slugs().albumPhotos).fields)).toContain(
      slugs().albums,
    )
    const masthead = relationsIn(
      payload.globals.config.find(({ slug }) => slug === slugs().header)!
        .fields,
    )
    expect(masthead).toContain(slugs().pages)
    const defaults = Object.values(CONTENT_SLUGS) as string[]
    for (const relations of [post, masthead]) {
      expect(relations.filter((slug) => defaults.includes(slug))).toEqual([])
    }
  })
})
