import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import { profilePlugin } from '../../src'
import { sendNoAccountNotice } from '../../src/auth/no-account-notice'
import { sendWelcomeMail } from '../../src/auth/welcome-mail'
import { getProfileOptions } from '../../src/options'

/**
 * A site that sets `auth.baseUrl` ("the origin of the links in auth
 * emails") and no Payload `serverURL` (a preview that answers at two
 * addresses, or a plugin-only site) still mails links a reader can click.
 * Here, the "this was not me, undo" link of an address change.
 */

const ORIGIN = 'https://members.example.org'
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)
const stamp = Date.now().toString(36)

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PROFILE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_profile',
        },
        push: true,
        schemaName: 'mailed_link_origin',
      }),
      plugins: [
        messagingPlugin({ site: { name: 'Example Organization' } }),
        profilePlugin({
          access: {
            manageCredentials: signedIn,
            updateUsers: signedIn,
            eraseUsers: signedIn,
            writeUserRecords: signedIn,
            manageUserRecords: signedIn,
            memorializeUsers: signedIn,
            mergeUsers: signedIn,
            readUsers: signedIn,
            reassignUserRecords: signedIn,
          },
          auth: { baseUrl: ORIGIN },
        }),
      ],
      secret: 'pravaha-profile-mailed-link-origin',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
  sink = mkdtempSync(join(tmpdir(), 'pravaha-profile-mailed-link-'))
  getMessagingOptions(payload).mail.sink = sink
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** The mails the sink holds for an address. */
const mailTo = (address: string) =>
  readdirSync(sink)
    .map(
      (file) =>
        JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
          html: string
          to: string
        },
    )
    .filter((mail) => mail.to === address)

/**
 * The addresses the plugin's own part of a mail links to. The layout's link
 * to the site is the messaging plugin's, and empty here.
 */
const linksIn = (html: string) =>
  [...html.matchAll(/href="([^"]*)"/g)]
    .map((match) => match[1] ?? '')
    .filter((link) => link !== '')

describe('mailed links with auth.baseUrl set and no serverURL', () => {
  it('mails the old address an undo link that starts at the site origin', async () => {
    // Precondition: Payload's serverURL is empty, auth.baseUrl is set.
    expect(payload.config.serverURL).toBe('')

    const first = `first-${stamp}@example.test`
    const person = await payload.create({
      collection: 'users',
      data: {
        email: first,
        emailVerified: true,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      data: {
        email: `second-${stamp}@example.test`,
        emailVerified: true,
      } as never,
      id: person.id,
      overrideAccess: true,
    })
    await payload.jobs.run({ limit: 1000, overrideAccess: true, queue: 'mail' })

    const sent = existsSync(sink)
      ? readdirSync(sink).map(
          (file) =>
            JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
              text: string
              to: string
            },
        )
      : []
    const undoMail = sent.find(
      (mail) => mail.to === first && mail.text.includes('revert-email?token='),
    )
    // Precondition: the undo mail went out.
    expect(undoMail, JSON.stringify(sent.map((mail) => mail.to))).toBeDefined()

    const link = undoMail!.text.match(/\S*revert-email\?token=\S+/)![0]
    expect(link.startsWith(`${ORIGIN}/`), link).toBe(true)
  })

  it('starts every link of the welcome email at the site origin', async () => {
    const email = `welcome-${stamp}@example.test`
    const member = await payload.create({
      collection: 'users',
      data: { email, emailVerified: true } as never,
      overrideAccess: true,
    })
    await sendWelcomeMail(payload, { userId: member.id, via: 'link' })
    await payload.jobs.run({ limit: 1000, overrideAccess: true, queue: 'mail' })

    const [mail] = mailTo(email)
    // Precondition: the welcome email went out, with links.
    expect(mail).toBeDefined()
    const links = linksIn(mail?.html ?? '')
    expect(links.length).toBeGreaterThan(0)
    expect(links.filter((link) => !link.startsWith(`${ORIGIN}/`))).toEqual([])
  })

  it('starts the links of the email to an address with no account at the site origin', async () => {
    const options = getProfileOptions(payload)
    const email = `no-account-${stamp}@example.test`
    options.captcha = {
      provider: 'cloudflare-turnstile',
      secretKey: 'a-secret-for-the-stand-in',
    }
    try {
      await sendNoAccountNotice(payload, { asked: 'signIn', email })
    } finally {
      options.captcha = undefined
    }
    await payload.jobs.run({ limit: 1000, overrideAccess: true, queue: 'mail' })

    const [mail] = mailTo(email)
    // Precondition: the email went out, with links.
    expect(mail).toBeDefined()
    const links = linksIn(mail?.html ?? '')
    expect(links.length).toBeGreaterThan(0)
    expect(links.filter((link) => !link.startsWith(`${ORIGIN}/`))).toEqual([])
  })
})
