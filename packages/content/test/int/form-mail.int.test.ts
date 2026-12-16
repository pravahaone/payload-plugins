import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'
import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'

import { content } from '../../src'

/**
 * The mail a form sends, in an app that installs the messaging plugin, as
 * the plugin asks: sent once the submission has committed, so a slow mail
 * server never holds the form's row, which the guard locks to count the
 * form's recent submissions. Its own Postgres schema in the package's
 * database.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))
const stamp = Date.now().toString(36)

// This app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

const config = buildConfig({
  collections: [
    {
      slug: 'media',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, '../../dev/media') },
    },
    { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    pool: {
      connectionString:
        process.env.PRAVAHA_CONTENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_content',
    },
    push: true,
    schemaName: 'form_mail',
  }),
  editor: lexicalEditor(),
  plugins: [
    messagingPlugin({ site: { name: 'Example Organization' } }),
    ...content({
      access: {
        addPhotos: signedIn,
        authorPosts: signedIn,
        manageAlbums: signedIn,
        manageForms: signedIn,
        manageHeaderAndFooter: signedIn,
        manageLegalDocuments: signedIn,
        managePages: signedIn,
        managePosts: signedIn,
        manageRedirects: signedIn,
        manageTags: signedIn,
        publishContent: signedIn,
        reindexSearch: signedIn,
        updateLegalDocuments: signedIn,
      },
      albums: { staticDir: path.resolve(dirname, '../../dev/album-photos') },
      notify: { legal: () => [] },
    }),
  ],
  secret: 'pravaha-content-form-mail',
  serverURL: 'https://example.com',
  telemetry: false,
})

let payload: Payload
/** What reached the email adapter. */
let sent: Record<string, unknown>[] = []
/** While set, the next send waits for it: a mail server slow to answer. */
let slow: Promise<void> | undefined
/** Called when that send starts waiting. */
let onSlowSend: (() => void) | undefined

beforeAll(async () => {
  payload = await getPayload({ config })
  payload.sendEmail = (async (message: Record<string, unknown>) => {
    const wait = slow
    if (wait) {
      slow = undefined
      onSlowSend?.()
      await wait
    }
    sent.push(message)
  }) as never
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const text = (value: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text: value, version: 1 }],
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
})

/** Posts a submission as a visitor's browser does; resolves to the status. */
const post = async (form: number | string, email: string) => {
  const response = await handleEndpoints({
    config,
    request: new Request('https://example.com/api/form-submissions', {
      body: JSON.stringify({
        form,
        submissionData: [{ field: 'email', value: email }],
      }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    }),
  })
  return response.status
}

const after = (ms: number) =>
  new Promise<'still waiting'>((resolve) =>
    setTimeout(() => resolve('still waiting'), ms),
  )

describe('the mail a form sends', () => {
  it('does not hold the form while the mail server answers', async () => {
    const form = await payload.create({
      collection: 'forms',
      data: {
        confirmationMessage: text('Thank you.'),
        confirmationType: 'message',
        emails: [
          {
            bcc: `records-${stamp}@real.tld`,
            cc: `office-${stamp}@real.tld`,
            emailFrom: `"Example Organization" <forms-${stamp}@real.tld>`,
            emailTo: '{{email}}',
            message: text('We have your message.'),
            subject: 'Thank you for writing',
          },
        ],
        fields: [{ blockType: 'email', label: 'Your email', name: 'email' }],
        submitButtonLabel: 'Send',
        title: `Mail ${stamp}`,
      } as never,
      overrideAccess: true,
    })

    let release = () => {}
    slow = new Promise((resolve) => {
      release = resolve
    })
    const entered = new Promise<void>((resolve) => {
      onSlowSend = resolve
    })
    sent = []
    const first = post(form.id, `first-${stamp}@real.tld`)
    let second: Promise<number> | undefined
    try {
      // The first submission is either done or held in its send.
      await Promise.race([first, entered])
      second = post(form.id, `second-${stamp}@real.tld`)
      expect(await Promise.race([second, after(5_000)])).toBe(201)
    } finally {
      release()
      await Promise.all([first, second])
    }
    expect(await first).toBe(201)

    // Nothing is sent before the submission commits.
    expect(sent).toHaveLength(0)
    await deliverQueuedMail(payload)
    const toFirst = sent.filter((mail) =>
      [mail.to].flat().includes(`first-${stamp}@real.tld`),
    )
    expect(toFirst).toHaveLength(1)
    // The sender and the copies the form names, as the form builder sends them.
    expect(toFirst[0]).toMatchObject({
      bcc: `records-${stamp}@real.tld`,
      cc: `office-${stamp}@real.tld`,
      from: `"Example Organization" <forms-${stamp}@real.tld>`,
      subject: 'Thank you for writing',
    })
    expect(String(toFirst[0]!.html)).toContain('We have your message.')
    expect(String(toFirst[0]!.text)).toContain('We have your message.')
    // One message per submission, its copies on it.
    expect(
      sent
        .filter((mail) => mail.subject === 'Thank you for writing')
        .flatMap((mail) => [mail.to].flat())
        .sort(),
    ).toEqual([`first-${stamp}@real.tld`, `second-${stamp}@real.tld`].sort())
  })

  it('sends an email the form gave no message', async () => {
    const form = await payload.create({
      collection: 'forms',
      data: {
        confirmationMessage: text('Thank you.'),
        confirmationType: 'message',
        emails: [{ emailTo: '{{email}}', subject: `No message ${stamp}` }],
        fields: [{ blockType: 'email', label: 'Your email', name: 'email' }],
        submitButtonLabel: 'Send',
        title: `No message ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    sent = []
    expect(await post(form.id, `third-${stamp}@real.tld`)).toBe(201)
    await deliverQueuedMail(payload)
    expect(sent.map((mail) => [mail.to, mail.subject])).toEqual([
      [`third-${stamp}@real.tld`, `No message ${stamp}`],
    ])
  })
})
