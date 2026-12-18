import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { updateEmailRows } from '../../src/account/user-emails'
import { getAuth } from '../../src/auth'

/**
 * Apple gives a member who keeps their address private a relay address, on
 * `privaterelay.appleid.com` or, for a newer one, on `private.icloud.com`.
 * The plugin treats either as any other address: it signs up, and a member
 * who types it is mailed a sign-in link or code there. Mail to a member goes
 * to the primary address, also once they have added another.
 */

const BASE = 'http://localhost:3000/api/auth'
const PASSWORD = 'relay-address-password-1'

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'relay-address-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)

/** The cookies a response set, to send next. */
const getCookies = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((each) => each.split(';')[0]!)
    .join('; ')

const call = (path: string, body?: object, cookie = ''): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${BASE}${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(cookie ? { cookie } : {}),
      },
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
    }),
  )

type Mail = { subject: string; text: string; to: string }

/** The messages the sink holds for an address, oldest first. */
const mailTo = (to: string): Mail[] =>
  readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')) as Mail)
    .filter((mail) => mail.to === to)

const getMail = (to: string, subject: string): Mail => {
  const mail = mailTo(to).find((each) => each.subject === subject)
  if (!mail) throw new Error(`no mail "${subject}" to ${to}`)
  return mail
}

/** A member with a password and a confirmed address. */
const createMember = async (email: string) => {
  const signedUp = await call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Relay Address',
    password: PASSWORD,
  })
  expect(signedUp.status).toBe(200)
  const member = await payload.findOne({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  })
  await payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: member!.id } },
  })
  return member!.id
}

const getSessionEmail = async (cookie: string): Promise<string | undefined> =>
  (
    (await (await call('/get-session', undefined, cookie)).json()) as null | {
      user: { email: string }
    }
  )?.user.email

describe.each(['privaterelay.appleid.com', 'private.icloud.com'])(
  'an address on %s',
  (domain) => {
    const email = `relay-${stamp}@${domain}`

    it('signs up, and is sent the mail that confirms it', async () => {
      await createMember(email)
      expect(getMail(email, 'Verify your email').to).toBe(email)
    })

    it('signs in by the link emailed to it', async () => {
      await call('/sign-in/magic-link', { callbackURL: '/en/account', email })
      const link = getMail(email, 'Your sign-in link')
        .text.match(/https?:\/\/\S+/g)
        ?.find((url) => url.includes('token='))
      const token = new URL(link!).searchParams.get('token')
      const followed = await call(
        `/magic-link/verify?token=${token}&callbackURL=%2Fen%2Faccount`,
      )

      expect(await getSessionEmail(getCookies(followed))).toBe(email)
    })

    it('signs in by the code emailed to it', async () => {
      await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })
      const otp = getMail(email, 'Your sign-in code').text.match(/\b\d{6}\b/)
      const signedIn = await call('/sign-in/email-otp', { email, otp: otp![0] })

      expect(signedIn.status).toBe(200)
      expect(await getSessionEmail(getCookies(signedIn))).toBe(email)
    })
  },
)

describe('a member who added another address', () => {
  it('is still written to at the primary one', async () => {
    const primary = `relay-primary-${stamp}@privaterelay.appleid.com`
    const added = `relay-added-${stamp}@example.test`
    const id = await createMember(primary)
    await updateEmailRows({
      mutate: (rows) => [
        ...rows,
        { address: added, isPrimary: false } as (typeof rows)[number],
      ],
      payload,
      userId: id,
    })
    const signedIn = await call('/sign-in/email', {
      email: primary,
      password: PASSWORD,
    })

    const changed = await call(
      '/change-password',
      { currentPassword: PASSWORD, newPassword: `${PASSWORD}-next` },
      getCookies(signedIn),
    )
    expect(changed.status).toBe(200)
    // The notice is queued with the write that changed the password.
    await deliverQueuedMail(payload)
    expect(getMail(primary, 'Your password was changed').to).toBe(primary)
    expect(mailTo(added)).toEqual([])
  })
})
