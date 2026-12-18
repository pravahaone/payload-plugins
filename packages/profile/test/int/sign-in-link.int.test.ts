import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { describeSignInLink, getAuth } from '../../src/auth'

/**
 * The sign-in mail links to the site's page, which waits for a press: a
 * mail scanner that fetches the link spends nothing. The page reads what the
 * link would do, and the press goes on to Better Auth's own route.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'sign-in-link-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
})

beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
const ORIGIN = 'http://localhost:3000'

const call = (path: string, body?: object): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      method: body ? 'POST' : 'GET',
    }),
  )

/** Asks for a link as a sign-up would, and returns the one mailed. */
const mailedLink = async (email: string): Promise<URL> => {
  await call('/sign-in/magic-link', {
    callbackURL: '/en/account',
    email,
    metadata: { acceptedTerms: true },
  })
  const texts = readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
    .filter((mail: { to: string }) => mail.to === email)
    .map((mail: { text: string }) => mail.text)
    .reverse()
  const links = texts.flatMap((text) => text.match(/https?:\/\/\S+/g) ?? [])
  return new URL(links.find((link) => link.includes('token='))!)
}

/** What the page's button does: the link's own query, at Better Auth's route. */
const press = (link: URL): Promise<Response> =>
  call(`/magic-link/verify${link.search}`)

const sessionsOf = async (email: string): Promise<number> => {
  const user = await payload.find({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  })
  if (!user.docs[0]) return 0
  const sessions = await payload.find({
    collection: 'sessions',
    overrideAccess: true,
    where: { user: { equals: user.docs[0].id } },
  })
  return sessions.totalDocs
}

describe('the emailed sign-in link', () => {
  it('opens the page that waits for a press, with its token and where to land', async () => {
    const link = await mailedLink(`link-page-${stamp}-1@example.test`)

    expect(link.origin).toBe(ORIGIN)
    expect(link.pathname).toBe('/en/auth/sign-in-link')
    expect(link.searchParams.get('token')).toMatch(/^[A-Za-z]{32}$/)
    expect(link.searchParams.get('callbackURL')).toBe('/en/account')
  })

  it('is described for a new address without being spent, and the press then joins', async () => {
    const email = `link-page-${stamp}-2@example.test`
    const link = await mailedLink(email)
    const token = link.searchParams.get('token')!

    const first = await describeSignInLink(payload, token)
    const second = await describeSignInLink(payload, token)
    expect(first).toEqual({
      action: `${ORIGIN}/api/auth/magic-link/verify`,
      email,
      signsUp: true,
    })
    expect(second).toEqual(first)
    expect(await sessionsOf(email)).toBe(0)

    const pressed = await press(link)
    expect(pressed.headers.get('location')).not.toContain('error=')
    expect(await sessionsOf(email)).toBe(1)
  })

  it('is described as a sign-in for an address that has an account', async () => {
    const email = `link-page-${stamp}-3@example.test`
    await call('/sign-up/email', {
      acceptedTerms: true,
      email,
      name: 'Link Page',
      password: `Pw-${stamp}-long-enough-9`,
    })

    const token = (await mailedLink(email)).searchParams.get('token')!
    expect(await describeSignInLink(payload, token)).toMatchObject({
      email,
      signsUp: false,
    })
  })

  it('says nothing of a link that was used, has run out, or was made up', async () => {
    const email = `link-page-${stamp}-4@example.test`
    const used = await mailedLink(email)
    await press(used)
    expect(
      await describeSignInLink(payload, used.searchParams.get('token')!),
    ).toBeUndefined()

    const late = `link-page-${stamp}-5@example.test`
    const before = new Date().toISOString()
    const token = (await mailedLink(late)).searchParams.get('token')!
    await payload.update({
      collection: 'verifications',
      data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
      overrideAccess: true,
      where: { createdAt: { greater_than_equal: before } },
    })
    expect(await describeSignInLink(payload, token)).toBeUndefined()

    expect(await describeSignInLink(payload, 'a'.repeat(32))).toBeUndefined()
    expect(await describeSignInLink(payload, '')).toBeUndefined()
  })
})
