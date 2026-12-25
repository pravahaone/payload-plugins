import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildEditorState } from '@payloadcms/richtext-lexical'
import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import type { GlossaryEntry } from '../../src/types'

let payload: Payload

const stamp = Date.now()

const paragraph = (children: object[]) => ({
  children,
  direction: null,
  format: '',
  indent: 0,
  type: 'paragraph',
  version: 1,
})

/** Returns a rich text whose one word is linked to an entry. */
const markTerm = (word: string, entry: number | string) =>
  buildEditorState({
    nodes: [
      paragraph([
        {
          children: [{ format: 0, text: word, type: 'text', version: 1 }],
          direction: null,
          fields: {
            doc: { relationTo: 'glossary', value: entry },
            linkType: 'internal',
            newTab: false,
          },
          format: '',
          indent: 0,
          type: 'link',
          version: 3,
        },
      ]) as never,
    ],
  })

/** Returns the entry a text's one marked word brings. */
const getMarkedEntry = (content: unknown): unknown =>
  (
    content as {
      root: {
        children: {
          children: { fields: { doc: { value: unknown } } }[]
        }[]
      }
    }
  ).root.children[0]!.children[0]!.fields.doc.value

const createEntry = (data: object, draft = false) =>
  payload.create({
    collection: 'glossary',
    data: { _status: draft ? 'draft' : 'published', ...data } as never,
    draft,
    locale: 'en',
    overrideAccess: true,
  }) as Promise<GlossaryEntry>

const readAsVisitor = (
  id: number | string,
  locale: 'en' | 'es',
  fallbackLocale?: false,
) =>
  payload.findOne({
    collection: 'glossary',
    fallbackLocale,
    locale,
    overrideAccess: false,
    where: { id: { equals: id } },
  }) as Promise<GlossaryEntry | null>

let abbreviation: GlossaryEntry
let page: { id: number | string }

beforeAll(async () => {
  payload = await getPayload({ config })
  page = await payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      title: `Network messages ${stamp}`,
    } as never,
    locale: 'en',
    overrideAccess: true,
  })
  abbreviation = await createEntry({
    expansion: 'Internet Control Message Protocol',
    meaning: 'The messages a network sends about itself.',
    page: { relationTo: 'pages', value: page.id },
    term: `ICMP ${stamp}`,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('an entry read by a visitor', () => {
  it('has one slug for every language, made from its term', async () => {
    expect(abbreviation.slug).toBe(`icmp-${stamp}`)
    expect((await readAsVisitor(abbreviation.id, 'es'))?.slug).toBe(
      `icmp-${stamp}`,
    )
  })

  it('names the default language where the meaning is not written in theirs', async () => {
    expect(await readAsVisitor(abbreviation.id, 'es')).toMatchObject({
      expansion: 'Internet Control Message Protocol',
      language: 'en',
      meaning: 'The messages a network sends about itself.',
    })
    expect(await readAsVisitor(abbreviation.id, 'en')).toMatchObject({
      language: 'en',
    })
  })

  it('is whole in one language, with no part from another', async () => {
    const entry = await createEntry({
      expansion: 'Deoxyribonucleic acid',
      meaning: 'The molecule that carries what a living thing inherits.',
      term: `DNA ${stamp}`,
    })
    await payload.update({
      collection: 'glossary',
      data: {
        _status: 'published',
        meaning: 'La molécula que lleva lo que hereda un ser vivo.',
        term: `ADN ${stamp}`,
      } as never,
      id: entry.id,
      locale: 'es',
      overrideAccess: true,
    })
    const spanish = await readAsVisitor(entry.id, 'es')
    expect(spanish).toMatchObject({
      language: 'es',
      meaning: 'La molécula que lleva lo que hereda un ser vivo.',
      slug: `dna-${stamp}`,
      term: `ADN ${stamp}`,
    })
    // Its full form is not written in Spanish yet.
    expect(spanish?.expansion ?? null).toBeNull()
  })

  it('shows an editor what a language lacks, without a fallback', async () => {
    const entry = await readAsVisitor(abbreviation.id, 'es', false)
    expect(entry?.meaning ?? null).toBeNull()
    expect(entry?.language ?? null).toBeNull()
  })

  it('is not found before it is published', async () => {
    const draft = await createEntry(
      { meaning: 'Not ready.', term: `Draft ${stamp}` },
      true,
    )
    expect(await readAsVisitor(draft.id, 'en')).toBeNull()
  })
})

describe('a word linked to an entry', () => {
  const readPost = async (entry: number | string, depth?: number) => {
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: markTerm('the word', entry),
        title: `Terms ${stamp} ${entry} ${depth}`,
      } as never,
      locale: 'en',
      overrideAccess: true,
    })
    const read = await payload.findOne({
      collection: 'posts',
      depth,
      locale: 'es',
      overrideAccess: false,
      where: { id: { equals: post.id } },
    })
    return getMarkedEntry(read!.content)
  }

  it.each([undefined, 1, 2, 3])(
    'brings what is shown beside it, at depth %s',
    async (depth) => {
      expect(await readPost(abbreviation.id, depth)).toMatchObject({
        _status: 'published',
        expansion: 'Internet Control Message Protocol',
        language: 'en',
        meaning: 'The messages a network sends about itself.',
        pagePath: `/network-messages-${stamp}`,
        path: `glossary#icmp-${stamp}`,
        slug: `icmp-${stamp}`,
        term: `ICMP ${stamp}`,
      })
    },
  )

  it('brings no path of a page the reader may not open', async () => {
    const hidden = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        title: `Unpublished ${stamp}`,
      } as never,
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })
    const entry = await createEntry({
      meaning: 'Its page is not ready.',
      page: { relationTo: 'pages', value: hidden.id },
      term: `Waiting ${stamp}`,
    })
    expect(await readPost(entry.id)).toMatchObject({
      meaning: 'Its page is not ready.',
      pagePath: null,
    })
  })

  it('brings no words of an entry that is not published', async () => {
    const draft = await createEntry(
      { meaning: 'Not ready.', term: `Unready ${stamp}` },
      true,
    )
    const brought = await readPost(draft.id)
    expect(JSON.stringify(brought)).not.toContain('Not ready.')
  })
})

describe('an entry’s path', () => {
  const readPath = async (id: number | string, locale: 'en' | 'es') =>
    (
      await payload.findByID({
        collection: 'glossary',
        draft: true,
        id,
        locale,
        overrideAccess: true,
      })
    ).path

  it('is its place on the glossary page, in every language', async () => {
    expect(await readPath(abbreviation.id, 'en')).toBe(`glossary#icmp-${stamp}`)
    expect(await readPath(abbreviation.id, 'es')).toBe(`glossary#icmp-${stamp}`)
  })

  it('is empty until the entry is published, also for a job that reads everything', async () => {
    const draft = await createEntry(
      { meaning: 'Not ready.', term: `Pathless ${stamp}` },
      true,
    )
    expect(await readPath(draft.id, 'en')).toBeNull()
  })
})

describe('an entry unpublished in one language', () => {
  it('is not there for a reader of that language, and stays in the others', async () => {
    const { id } = await createEntry({
      meaning: 'Kept in English.',
      term: `One language ${stamp}`,
    })
    const save = (locale: 'en' | 'es', data: object) =>
      payload.update({
        collection: 'glossary',
        data: data as never,
        id,
        locale,
        overrideAccess: true,
      })
    await save('es', {
      _status: 'published',
      meaning: 'Texto en español.',
      term: 'Un idioma',
    })
    expect(await readAsVisitor(id, 'es')).toMatchObject({ language: 'es' })
    await save('es', { _status: 'draft' })

    // Also after the default language is published again.
    for (const meaning of ['Kept in English.', 'Changed in English.']) {
      await save('en', { _status: 'published', meaning })
      expect(await readAsVisitor(id, 'es')).toBeNull()
      expect(await readAsVisitor(id, 'en')).toMatchObject({ meaning })
      const read = (locale: 'en' | 'es') =>
        payload.findByID({
          collection: 'glossary',
          id,
          locale,
          overrideAccess: true,
        })
      expect((await read('es')).path).toBeNull()
      expect((await read('en')).path).toBe(`glossary#one-language-${stamp}`)
    }
  })
})

describe('a text whose entry was deleted', () => {
  it('keeps the word, brings nothing for it, and can still be saved', async () => {
    const entry = await createEntry({
      meaning: 'Soon gone.',
      term: `Deleted ${stamp}`,
    })
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: markTerm('the word', entry.id),
        title: `Deleted term ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'glossary',
      id: entry.id,
      overrideAccess: true,
    })
    const saved = await payload.update({
      collection: 'posts',
      data: { _status: 'published', title: `Deleted term ${stamp}, saved` },
      id: post.id,
      overrideAccess: true,
    })
    expect(JSON.stringify(saved.content)).toContain('the word')
    expect(getMarkedEntry(saved.content)).toBe(entry.id)
  })
})

describe('the meaning', () => {
  const long = 'a'.repeat(241)

  it('is refused past 240 characters where a person writes it', async () => {
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `glossary-${stamp}@example.com`,
        grants: [{ role: 'content:editor' }],
        password: 'a password for the test',
      } as never,
      overrideAccess: true,
    })
    const write = (meaning: string) =>
      payload.update({
        collection: 'glossary',
        data: { meaning } as never,
        id: abbreviation.id,
        locale: 'en',
        overrideAccess: false,
        user,
      })
    await expect(write(long)).rejects.toThrow(/Meaning/)
    await expect(write('Short enough.')).resolves.toMatchObject({
      meaning: 'Short enough.',
    })
  })

  it('may be longer where a machine translates it', async () => {
    await expect(
      payload.update({
        collection: 'glossary',
        data: {
          _status: 'published',
          meaning: long,
          term: `ICMP ${stamp}`,
        } as never,
        id: abbreviation.id,
        locale: 'es',
        overrideAccess: true,
      }),
    ).resolves.toMatchObject({ meaning: long })
  })
})
