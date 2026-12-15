import { afterEach, describe, expect, it, vi } from 'vitest'

import { exitPreview, fetchPageSuggestions, submitForm } from '../src/api'
import { groupHits } from '../src/lib/search'

/**
 * The module's requests (`./api`): what each sends and
 * what it makes of the answer, with the browser's `fetch` stood in for.
 */

const respond = (status: number, body: unknown) =>
  vi.fn(
    async (_url: string, _init?: RequestInit) =>
      ({ json: async () => body, status }) as Response,
  )

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('submitForm', () => {
  it('posts the answers as the form builder expects, with the challenge and the honeypot', async () => {
    const fetch = respond(201, { doc: { id: 1 } })
    vi.stubGlobal('fetch', fetch)
    const result = await submitForm({
      captchaToken: 'tok',
      collection: 'inquiries',
      data: { email: 'a@b.c', name: 'Ann' },
      form: 7,
      honeypot: '',
    })
    expect(result).toEqual({ ok: true })
    const [url, init] = fetch.mock.calls[0]!
    // The site's slug for the submissions collection names the endpoint.
    expect(url.endsWith('/api/inquiries')).toBe(true)
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({ 'x-captcha-response': 'tok' })
    expect(JSON.parse(init?.body as string)).toEqual({
      form: 7,
      submissionData: [
        { field: 'email', value: 'a@b.c' },
        { field: 'name', value: 'Ann' },
      ],
      website: '',
    })
  })

  it('returns a refusal with the body the message is taken from', async () => {
    vi.stubGlobal('fetch', respond(403, { errors: [{ message: 'No' }] }))
    expect(
      await submitForm({ collection: 'form-submissions', data: {}, form: 'f' }),
    ).toEqual({
      body: { errors: [{ message: 'No' }] },
      ok: false,
      status: 403,
    })
  })
})

describe('exitPreview', () => {
  it('calls the route that ends draft mode, the module’s by default', async () => {
    const fetch = respond(200, {})
    vi.stubGlobal('fetch', fetch)
    await exitPreview()
    await exitPreview('/custom/exit')
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/next/exit-preview',
      '/custom/exit',
    ])
  })
})

describe('fetchPageSuggestions', () => {
  it('sends the few words it looks up, never the message as written', async () => {
    const fetch = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        ({ json: async () => ({ pages: [] }), ok: true }) as Response,
    )
    vi.stubGlobal('fetch', fetch)
    await fetchPageSuggestions({
      locale: 'en',
      text: 'My son was diagnosed last spring and we need help with rent and food',
    })
    const query = new URL(fetch.mock.calls[0]![0], 'http://x').searchParams
    expect(query.get('q')?.split(' ').sort()).toEqual(
      ['diagnosed', 'spring', 'last', 'need', 'help', 'with'].sort(),
    )
  })
})

describe('groupHits', () => {
  it('groups by collection label in arrival order', () => {
    const hit = (label: string, title: string) =>
      ({ collection: label, href: '/', id: title, label, title }) as const
    expect(
      groupHits([hit('pages', 'a'), hit('posts', 'b'), hit('pages', 'c')]),
    ).toEqual([
      { items: [hit('pages', 'a'), hit('pages', 'c')], label: 'pages' },
      { items: [hit('posts', 'b')], label: 'posts' },
    ])
  })
})
