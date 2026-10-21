import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * The SEO tab's generate buttons and search preview, through the plugin's
 * endpoints as the panel calls them: the fields are placed by hand, and the
 * plugin authorizes a collection that carries them. The preview shows the
 * address the site serves the document at, in the language being edited.
 */

let payload: Payload
let editor: unknown

beforeAll(async () => {
  payload = await getPayload({ config })
  editor = await payload.create({
    collection: 'users',
    data: {
      email: `seo-editor-${Date.now().toString(36)}@example.test`,
      grants: [{ note: 'test', role: 'content:administrator' }],
      name: 'Editor',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** What a generate button posts: its collection, the form's data, its language. */
const generate = async (
  what: 'title' | 'url',
  body: {
    collectionSlug: string
    doc: Record<string, unknown>
    id?: number | string
    locale: string
  },
): Promise<{ result?: string; status: number }> => {
  const endpoint = payload.config.endpoints.find(
    (each) => each.path === `/plugin-seo/generate-${what}`,
  )!
  const req = await createPayloadRequest({ payload, user: editor as never })
  req.json = async () => body
  try {
    const response = await endpoint.handler(req)
    return { ...(await response.json()), status: response.status }
  } catch (error) {
    return { status: (error as { status?: number }).status ?? 500 }
  }
}

describe('the SEO tab', () => {
  it('previews a legal document under its own segment, in the language edited', async () => {
    // The administrator edits a legal document's text, and creates none, so
    // the preview is of one that exists.
    const legal = await payload.create({
      collection: 'legal-documents',
      data: {
        body: {
          root: {
            children: [
              {
                children: [
                  { text: 'We keep little.', type: 'text', version: 1 },
                ],
                type: 'paragraph',
                version: 1,
              },
            ],
            type: 'root',
            version: 1,
          },
        },
        effectiveDate: new Date().toISOString(),
        slug: `privacy-${Date.now().toString(36)}`,
        title: 'Privacy',
        type: 'other',
        version: '1.0',
      } as never,
      overrideAccess: true,
    })
    expect(
      await generate('url', {
        collectionSlug: 'legal-documents',
        doc: { slug: 'privacy' },
        id: legal.id,
        locale: 'es',
      }),
    ).toEqual({
      result: `${payload.config.serverURL}/es/legal/privacy`,
      status: 200,
    })
  })

  it('previews a page at its stored path, and the site before it has one', async () => {
    expect(
      await generate('url', {
        collectionSlug: 'pages',
        doc: { path: 'about/team', slug: 'team' },
        locale: 'en',
      }),
    ).toEqual({
      result: `${payload.config.serverURL}/en/about/team`,
      status: 200,
    })
    expect(
      await generate('url', { collectionSlug: 'pages', doc: {}, locale: 'en' }),
    ).toEqual({ result: payload.config.serverURL, status: 200 })
  })

  it('generates a title, and refuses a collection without the fields', async () => {
    expect(
      await generate('title', {
        collectionSlug: 'posts',
        doc: { title: 'Spring letter' },
        locale: 'en',
      }),
    ).toMatchObject({ result: expect.stringMatching(/^Spring letter/) })
    expect(
      (
        await generate('title', {
          collectionSlug: 'forms',
          doc: { title: 'Contact' },
          locale: 'en',
        })
      ).status,
    ).toBe(403)
  })
})
