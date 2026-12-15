import { afterEach, describe, expect, it, vi } from 'vitest'

import { configureRequests, fetchJson, postJson } from '../src/request'

afterEach(() => {
  vi.unstubAllGlobals()
  configureRequests({})
})

const calls = (fetch: ReturnType<typeof vi.fn>) =>
  fetch.mock.calls.map((call) => call as unknown as [string, RequestInit])

describe('the request client', () => {
  it('goes to `/api` in the browser’s own language until the page says otherwise', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 400 }))
    vi.stubGlobal('fetch', fetch)
    await postJson('/users/1', 'PATCH', { name: 'x' })
    await fetchJson('/users/me')
    expect(calls(fetch).map(([url, init]) => [url, init.headers])).toEqual([
      ['/api/users/1', { 'Content-Type': 'application/json' }],
      ['/api/users/me', {}],
    ])
  })

  it('goes to the app’s API route, in the page’s language, once the page sets them', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    configureRequests({ apiRoute: '/payload-api', language: 'fr' })
    await fetchJson('/users/me')
    expect(calls(fetch)[0]).toEqual([
      '/payload-api/users/me',
      expect.objectContaining({ headers: { 'Accept-Language': 'fr' } }),
    ])
  })

  it('carries a header the caller adds, such as a captcha’s token', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    await postJson(
      '/registrations/request',
      'POST',
      {},
      { headers: { 'x-captcha-response': 'token' } },
    )
    expect(
      (fetch.mock.calls[0] as unknown as [string, RequestInit])[1].headers,
    ).toEqual({
      'Content-Type': 'application/json',
      'x-captcha-response': 'token',
    })
  })
})
