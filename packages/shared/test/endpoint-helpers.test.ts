import { describe, expect, it } from 'vitest'

import {
  readJsonBody,
  requireUser,
  createSignInRequiredResponse,
} from '../src/payload'

/** A request as an endpoint receives it: a real body and headers, on a Payload with no settings. */
const posted = (body: BodyInit | null, contentType?: string) =>
  Object.assign(
    new Request('http://localhost/api/thing', {
      body,
      headers: contentType ? { 'Content-Type': contentType } : {},
      method: 'POST',
    }),
    { payload: { config: {}, logger: { error: () => undefined } } },
  ) as never

describe('readJsonBody', () => {
  it('gives the object sent, read once however often it is asked', async () => {
    const req = posted('{"token":"t"}', 'application/json')
    expect(await readJsonBody(req)).toEqual({ token: 't' })
    expect(await readJsonBody(req)).toEqual({ token: 't' })
  })

  it('gives {} for no body or a body that is not an object', async () => {
    expect(await readJsonBody(posted(null, 'application/json'))).toEqual({})
    expect(await readJsonBody(posted('[1,2]', 'application/json'))).toEqual({})
    expect(await readJsonBody(posted('"text"', 'application/json'))).toEqual({})
  })

  it('gives {} for JSON sent without its Content-Type, as Payload reads it', async () => {
    expect(await readJsonBody(posted('{"token":"t"}'))).toEqual({})
  })

  it("answers JSON that does not parse with Payload's 400", async () => {
    await expect(
      readJsonBody(posted('{"token":', 'application/json')),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('refuses a body that carries a file, which a JSON endpoint takes none of', async () => {
    const form = new FormData()
    form.append(
      'file',
      new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
      'a.pdf',
    )
    const request = new Request('http://localhost/api/thing', {
      body: form,
      method: 'POST',
    })
    const req = Object.assign(request, {
      payload: { config: {}, logger: { error: () => undefined } },
    }) as never
    await expect(readJsonBody(req)).rejects.toMatchObject({ status: 415 })
  })
})

describe('requireUser and createSignInRequiredResponse', () => {
  it('give the user, or refuse with the module’s key', async () => {
    const user = { id: 'u1' }
    expect(
      requireUser({ user } as never, 'store.refusals.signInRequired'),
    ).toBe(user)
    expect(() =>
      requireUser({ user: null }, 'store.refusals.signInRequired'),
    ).toThrow('You must be signed in.')

    const response = createSignInRequiredResponse(
      'profile.refusals.signInRequired',
    )
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      message: 'You must be signed in.',
      refusal: { key: 'profile.refusals.signInRequired' },
    })
  })
})
