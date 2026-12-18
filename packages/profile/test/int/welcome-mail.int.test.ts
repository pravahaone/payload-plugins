import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { getOptionalSteps } from '../../src/account/get-optional-steps'
import { updateEmailRows } from '../../src/account/user-emails'
import { getAuth } from '../../src/auth'
import { queueWelcomeMail, sendWelcomeMail } from '../../src/auth/welcome-mail'

/**
 * Every new account gets one welcome mail once its address is confirmed,
 * whichever way the member joined: how they joined, the other ways to sign
 * in, and the first open optional step, the same one the server answers the
 * account pages, the avatar menu and the reminder.
 */

let payload: Payload
let sink: string

const WELCOME = /^Welcome to /

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'welcome-'))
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
let made = 0
const createAddress = () => `welcome-${stamp}-${++made}@example.test`

const post = (path: string, body: object): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      method: 'POST',
    }),
  )

/** Follows a mailed link's token to Better Auth's own route. */
const follow = (route: string, link: string): Promise<Response> => {
  const token = new URL(link).searchParams.get('token')
  return getAuth(payload).handler(
    new Request(
      `http://localhost:3000/api/auth${route}?token=${token}&callbackURL=%2Fen%2Faccount`,
      { headers: { origin: 'http://localhost:3000' }, redirect: 'manual' },
    ),
  )
}

type Mail = { html: string; subject: string; text: string; to: string }

/** The messages the sink holds for an address, oldest first. */
const mailTo = (to: string): Mail[] =>
  readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')) as Mail)
    .filter((mail) => mail.to === to)

const welcomesTo = (to: string): Mail[] =>
  mailTo(to).filter((mail) => WELCOME.test(mail.subject))

/** The first link in a mail's text whose address holds `part`. */
const linkIn = (mail: Mail | undefined, part: string): string => {
  const link = mail?.text
    .match(/https?:\/\/\S+/g)
    ?.find((url) => url.includes(part))
  if (!link) throw new Error(`no link with ${part} in the mail`)
  return link
}

const getMemberId = async (email: string): Promise<number | string> => {
  const member = await payload.findOne({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  })
  if (!member) throw new Error(`no account for ${email}`)
  return member.id
}

describe('the welcome mail', () => {
  it('welcomes a member who joined by an emailed link, naming the address and the first open step', async () => {
    const email = createAddress()
    await post('/sign-in/magic-link', {
      metadata: { acceptedTerms: true },
      callbackURL: '/en/account',
      email,
    })
    expect(welcomesTo(email)).toEqual([])
    await follow('/magic-link/verify', linkIn(mailTo(email)[0], 'token='))

    const [welcome, ...more] = welcomesTo(email)
    expect(more).toEqual([])
    expect(welcome?.text).toContain(
      `with the address ${email}, through a link we emailed to it.`,
    )
    expect(welcome?.text).toContain('You can also sign in these ways:')
    expect(welcome?.text).toContain('With Google, once you connect it')
    expect(welcome?.text).toContain('With a passkey, once you add one')
    expect(welcome?.text).toContain('With a password, once you set one')
    // The way just used, and a provider the site has not on, are not listed.
    expect(welcome?.text).not.toContain('With a link or code we email')
    expect(welcome?.text).not.toContain('With Apple')

    // The main button is the first open step the server answers.
    const steps = await getOptionalSteps(payload, {
      locale: 'en',
      userId: await getMemberId(email),
    })
    expect(steps?.firstOpen?.id).toBe('another-address')
    expect(welcome?.html).toContain(
      `href="http://localhost:3000${steps?.firstOpen?.href}"`,
    )
    expect(welcome?.text).toContain('Add an address')
    expect(welcome?.text).toContain(
      '3 optional steps left. Nothing here is required.',
    )
    expect(welcome?.html).toContain(
      'href="http://localhost:3000/en/account#account-checklist"',
    )
  })

  it('welcomes a member who joined with a password once the address is confirmed, and only once', async () => {
    const email = createAddress()
    await post('/sign-up/email', {
      acceptedTerms: true,
      email,
      name: 'Welcome',
      password: 'welcome-mail-password-1',
    })
    expect(welcomesTo(email)).toEqual([])

    const link = linkIn(mailTo(email)[0], 'token=')
    await follow('/verify-email', link)
    const [welcome, ...more] = welcomesTo(email)
    expect(more).toEqual([])
    expect(welcome?.text).toContain(`with the address ${email} and a password.`)
    expect(welcome?.text).toContain(`With a link or code we email to ${email}`)
    expect(welcome?.text).not.toContain('With a password')

    // The link followed again confirms nothing new.
    await follow('/verify-email', link)
    expect(welcomesTo(email)).toHaveLength(1)
  })

  it('welcomes a password sign-up that confirms the address by an emailed code', async () => {
    const email = createAddress()
    await post('/sign-up/email', {
      acceptedTerms: true,
      email,
      name: 'Code',
      password: 'welcome-mail-password-2',
    })
    await post('/email-otp/send-verification-otp', {
      email,
      type: 'email-verification',
    })
    const code = mailTo(email)
      .at(-1)
      ?.text.match(/\b\d{6}\b/)?.[0]
    const answer = await post('/email-otp/verify-email', { email, otp: code })
    expect(answer.status).toBe(200)
    const [welcome, ...more] = welcomesTo(email)
    expect(more).toEqual([])
    expect(welcome?.text).toContain(`with the address ${email} and a password.`)
  })

  it('welcomes a password sign-up that first confirms the address by signing in with an emailed link', async () => {
    const email = createAddress()
    await post('/sign-up/email', {
      acceptedTerms: true,
      email,
      name: 'Later',
      password: 'welcome-mail-password-3',
    })
    await post('/sign-in/magic-link', { callbackURL: '/en/account', email })
    await follow('/magic-link/verify', linkIn(mailTo(email).at(-1), 'token='))
    const member = await payload.findByID({
      collection: 'users',
      id: await getMemberId(email),
      overrideAccess: true,
    })
    expect(member.emailVerified).toBe(true)
    // Better Auth removes a password nobody proved, so the member joined by
    // the link and the password is one more way to add.
    const [welcome, ...more] = welcomesTo(email)
    expect(more).toEqual([])
    expect(welcome?.text).toContain(
      `with the address ${email}, through a link we emailed to it.`,
    )
    expect(welcome?.text).toContain('With a password, once you set one')

    // A second sign-in by a link confirms nothing new.
    await post('/sign-in/magic-link', { callbackURL: '/en/account', email })
    const second = mailTo(email).filter((mail) => !WELCOME.test(mail.subject))
    await follow('/magic-link/verify', linkIn(second.at(-1), 'token='))
    expect(welcomesTo(email)).toHaveLength(1)
  })

  it('welcomes an account once, whatever confirms it again', async () => {
    const email = createAddress()
    const member = await payload.create({
      collection: 'users',
      data: { email, emailVerified: true, name: 'Once' } as never,
      overrideAccess: true,
    })
    await queueWelcomeMail(payload, { userId: member.id, via: 'link' })
    await queueWelcomeMail(payload, { userId: member.id, via: 'google' })
    expect(welcomesTo(email)).toHaveLength(1)
  })

  it('names the next step once the first is done, as the server answers it', async () => {
    const email = createAddress()
    await post('/sign-in/magic-link', {
      metadata: { acceptedTerms: true },
      callbackURL: '/en/account',
      email,
    })
    await follow('/magic-link/verify', linkIn(mailTo(email)[0], 'token='))
    const userId = await getMemberId(email)
    await updateEmailRows({
      mutate: (rows) => [
        ...rows,
        {
          address: `second-${email}`,
          isPrimary: false,
        } as (typeof rows)[number],
      ],
      payload,
      userId,
    })

    await sendWelcomeMail(payload, { userId, via: 'link' })
    const steps = await getOptionalSteps(payload, { locale: 'en', userId })
    expect(steps?.firstOpen?.id).toBe('passkey')
    const again = welcomesTo(email).at(-1)
    expect(again?.html).toContain(
      `href="http://localhost:3000${steps?.firstOpen?.href}"`,
    )
    expect(again?.text).toContain('Add a passkey')
    expect(again?.text).toContain(
      '2 optional steps left. Nothing here is required.',
    )
  })

  it('writes in the language the member keeps for mail', async () => {
    const email = createAddress()
    const member = await payload.create({
      collection: 'users',
      data: {
        email,
        emailVerified: true,
        name: 'Bienvenida',
        preferredLocale: 'es',
      } as never,
      overrideAccess: true,
    })
    await sendWelcomeMail(payload, { userId: member.id, via: 'google' })
    const [welcome] = welcomesTo(email)
    expect(welcome).toBeUndefined()
    const spanish = mailTo(email).at(-1)
    expect(spanish?.subject).toMatch(/^Le damos la bienvenida a /)
    expect(spanish?.text).toContain(`con Google, como ${email}.`)
    expect(spanish?.text).toContain('Añadir una dirección')
    expect(spanish?.html).toContain('/es/account#account-emails-add')
  })

  it('sends none for an account made by the site, or one not yet confirmed', async () => {
    const made = createAddress()
    await payload.create({
      collection: 'users',
      data: { email: made, emailVerified: true, name: 'Made' } as never,
      overrideAccess: true,
    })
    expect(mailTo(made)).toEqual([])

    const waiting = createAddress()
    const unconfirmed = await payload.create({
      collection: 'users',
      data: { email: waiting, emailVerified: false, name: 'Waiting' } as never,
      overrideAccess: true,
    })
    await sendWelcomeMail(payload, { userId: unconfirmed.id, via: 'link' })
    expect(welcomesTo(waiting)).toEqual([])
  })
})
