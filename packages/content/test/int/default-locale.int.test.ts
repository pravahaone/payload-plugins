import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildEditorState } from '@payloadcms/richtext-lexical'
import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

let payload: Payload
const stamp = Date.now().toString(36)
const REFUSED =
  'Create this document in English first, then add other languages.'

const CONTENT = buildEditorState({ text: 'The text.' })

const create = (locale: string, title: unknown, collection = 'posts') =>
  payload.create({
    collection: collection as 'posts',
    data: {
      ...(collection === 'posts'
        ? { content: locale === 'all' ? { en: CONTENT } : CONTENT }
        : { hero: { type: 'none' }, layout: [] }),
      title,
    } as never,
    draft: true,
    locale: locale as 'en',
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a document with an address', () => {
  it('is not created in another language than the default one', async () => {
    for (const collection of ['posts', 'pages']) {
      await expect(
        create('es', `Primero ${stamp}`, collection),
      ).rejects.toMatchObject({ message: REFUSED, status: 400 })
      const { totalDocs } = await payload.count({
        collection: collection as 'posts',
        locale: 'es',
        overrideAccess: true,
        where: { title: { equals: `Primero ${stamp}` } },
      })
      expect(totalDocs).toBe(0)
    }
  })

  it('is created in the default language, takes another one, and is duplicated from there', async () => {
    const post = await create('en', `First ${stamp}`)
    const spanish = await payload.update({
      collection: 'posts',
      data: { title: `Después ${stamp}` } as never,
      draft: true,
      id: post.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect(spanish.title).toBe(`Después ${stamp}`)

    const copy = await payload.duplicate({
      collection: 'posts',
      draft: true,
      id: post.id,
      locale: 'es',
      overrideAccess: true,
    })
    const english = await payload.findByID({
      collection: 'posts',
      draft: true,
      id: copy.id,
      locale: 'en',
      overrideAccess: true,
    })
    expect(english.title).toContain(`First ${stamp}`)
  })

  it('is created in every language at once with a title in the default one', async () => {
    await expect(create('all', { es: `Todo ${stamp}` })).rejects.toThrow(
      REFUSED,
    )
    const post = await create('all', {
      en: `All ${stamp}`,
      es: `Todo ${stamp}`,
    })
    expect(post.id).toBeTruthy()
  })
})

describe('a document without an address', () => {
  it('is created in any language', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: { title: `Etiqueta ${stamp}` } as never,
      locale: 'es',
      overrideAccess: true,
    })
    expect(tag.title).toBe(`Etiqueta ${stamp}`)
  })
})
