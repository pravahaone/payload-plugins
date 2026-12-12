import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { deleteExpiredSubmissions } from '../../src/forms/routing'
import { suggestPages } from '../../src/search/suggest-pages'

/**
 * A form's submissions against a real database: written to the staff its
 * routes name by what the visitor chose, the language they wrote from
 * recorded, and deleted once the form keeps them no longer.
 */

let payload: Payload
let sent: { replyTo?: string; subject: string; text: string; to: string }[]
let previousSend: Payload['sendEmail']
const stamp = Date.now().toString(36)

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

beforeAll(async () => {
  payload = await getPayload({ config })
  sent = []
  previousSend = payload.sendEmail
  payload.sendEmail = (async (message: (typeof sent)[number]) => {
    sent.push(message)
  }) as never
})

afterAll(async () => {
  payload.sendEmail = previousSend
  await payload.db.destroy?.()
})

const contactForm = (overrides: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'forms',
    data: {
      confirmationMessage: text('Thank you.'),
      confirmationType: 'message',
      fields: [
        { blockType: 'text', label: 'Your name', name: 'name' },
        { blockType: 'email', label: 'Your email', name: 'email' },
        {
          blockType: 'select',
          label: 'What is this about?',
          name: 'topic',
          options: [
            { label: 'A book', value: 'books' },
            { label: 'Something else', value: 'other' },
          ],
        },
        { blockType: 'textarea', label: 'Message', name: 'message' },
      ],
      routes: [
        {
          equals: 'books',
          field: 'topic',
          to: [{ email: `shop-${stamp}@pravaha.org` }],
        },
        { to: [{ email: `office-${stamp}@pravaha.org` }] },
      ],
      submitButtonLabel: 'Send',
      title: `Contact ${stamp}`,
      ...overrides,
    } as never,
    overrideAccess: true,
  })

const submit = (form: number | string, topic: string, locale = 'en') =>
  payload.create({
    collection: 'form-submissions',
    data: {
      form,
      submissionData: [
        { field: 'name', value: 'A Visitor' },
        { field: 'email', value: `visitor-${stamp}@pravaha.org` },
        { field: 'topic', value: topic },
        { field: 'message', value: 'How can I buy this book?' },
      ],
    } as never,
    locale: locale as never,
    overrideAccess: true,
  })

describe('a contact form', () => {
  it('writes to every route that matches, once each, with the answers and a reply to the visitor', async () => {
    const form = await contactForm()
    sent = []
    const submission = await submit(form.id, 'books', 'es')

    expect((submission as { locale?: string }).locale).toBe('es')
    const notices = sent.filter((mail) => mail.subject.startsWith('Form sent'))
    expect(notices.map((mail) => mail.to).sort()).toEqual(
      [`shop-${stamp}@pravaha.org`, `office-${stamp}@pravaha.org`].sort(),
    )
    expect(notices[0]!.text).toContain('What is this about?')
    expect(notices[0]!.text).toContain('How can I buy this book?')
    expect(notices[0]!.replyTo).toBe(`visitor-${stamp}@pravaha.org`)

    sent = []
    await submit(form.id, 'other')
    expect(
      sent
        .filter((mail) => mail.subject.startsWith('Form sent'))
        .map((mail) => mail.to),
    ).toEqual([`office-${stamp}@pravaha.org`])
  })

  it('keeps a submission as long as its form says, and one kept for ever for ever', async () => {
    const brief = await contactForm({ keepFor: '30', routes: [] })
    const lasting = await contactForm({ keepFor: 'forever', routes: [] })
    expect((await contactForm({ routes: [] })).keepFor).toBe('180')
    const gone = await submit(brief.id, 'other')
    const kept = await submit(lasting.id, 'other')

    const req = await createPayloadRequest({ payload })
    const later = new Date(Date.now() + 31 * 86_400_000)
    expect(await deleteExpiredSubmissions(req, later)).toBeGreaterThanOrEqual(1)

    const left = await payload.find({
      collection: 'form-submissions',
      depth: 0,
      overrideAccess: true,
      where: { id: { in: [gone.id, kept.id] } },
    })
    expect(left.docs.map((doc) => doc.id)).toEqual([kept.id])
  })
  it('is not deleted while it has submissions, and says so', async () => {
    const form = await contactForm({ routes: [] })
    const submission = await submit(form.id, 'other')
    await expect(
      payload.delete({
        collection: 'forms',
        id: form.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/submissions \(1\)/),
      status: 409,
    })
    await payload.delete({
      collection: 'form-submissions',
      id: submission.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'forms',
      id: form.id,
      overrideAccess: true,
    })
  })
})

describe('who sent a submission', () => {
  const sentBy = async (form: number | string) => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `sender-${stamp}-${String(form)}@pravaha.org`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const submission = await payload.create({
      collection: 'form-submissions',
      data: {
        form,
        submissionData: [{ field: 'message', value: 'Hello' }],
      } as never,
      overrideAccess: true,
      user: { ...member, collection: 'users' } as never,
    })
    return { member, submission }
  }

  it('records the signed-in member, unless the form says not to', async () => {
    const recorded = await contactForm({ routes: [] })
    const { member, submission } = await sentBy(recorded.id)
    const stamped = submission.createdBy as {
      relationTo?: string
      value?: { id?: unknown } | number | string
    }
    expect(stamped?.relationTo).toBe('users')
    expect(
      String(
        typeof stamped?.value === 'object' ? stamped.value.id : stamped?.value,
      ),
    ).toBe(String(member.id))

    const unrecorded = await contactForm({
      doNotRecordSender: true,
      routes: [],
    })
    const anonymous = await sentBy(unrecorded.id)
    expect(anonymous.submission.createdBy ?? null).toBeNull()
    expect(
      (anonymous.submission as { updatedBy?: unknown }).updatedBy ?? null,
    ).toBeNull()
  })
})

describe('guiding a visitor before they write', () => {
  it('keeps an answer and a link on a select option', async () => {
    const form = await contactForm({
      fields: [
        {
          blockType: 'select',
          label: 'What is this about?',
          name: 'topic',
          options: [
            {
              answer: 'The shop takes orders and ships.',
              answerLinkLabel: 'Visit the shop',
              answerUrl: '/store',
              label: 'Buying a book',
              value: 'books',
            },
          ],
        },
      ],
      suggestPages: true,
    })
    const read = (await payload.findByID({
      collection: 'forms',
      id: form.id,
      depth: 0,
      overrideAccess: false,
    })) as unknown as {
      fields: { options?: { answer?: string; answerUrl?: string }[] }[]
      suggestPages?: boolean
    }
    expect(read.suggestPages).toBe(true)
    expect(read.fields[0]!.options?.[0]).toMatchObject({
      answer: 'The shop takes orders and ships.',
      answerUrl: '/store',
    })
  })

  it('offers the pages that match most of what the visitor wrote', async () => {
    const word = `zanthor${stamp}`
    const other = `quilvex${stamp}`
    const make = (title: string, body: string) =>
      payload.create({
        collection: 'pages',
        data: {
          _status: 'published',
          hero: { type: 'none' },
          layout: [
            {
              blockType: 'content',
              columns: [{ richText: text(body), size: 'full' }],
            },
          ],
          slug: title.toLowerCase().replaceAll(' ', '-'),
          title,
        } as never,
        draft: false,
        overrideAccess: true,
      })
    await make(`Both ${stamp}`, `${word} and ${other}`)
    await make(`One ${stamp}`, `only ${word}`)

    const pages = await suggestPages({
      locale: 'en',
      payload,
      text: `Could you tell me about ${word} and ${other} please?`,
    })
    expect(pages[0]?.title).toBe(`Both ${stamp}`)
    expect(pages.length).toBeGreaterThanOrEqual(2)
    expect(
      await suggestPages({ locale: 'en', payload, text: `Is ${word} open?` }),
    ).toEqual([])
  })
})

describe('a submission sent over the web', () => {
  /** A create as a visitor's post makes it: through the guard, in a transaction of its own. */
  const post = async (
    form: number | string,
    submissionData: unknown[],
    disableTransaction = false,
  ) => {
    const req = await createPayloadRequest({ payload })
    req.payloadAPI = 'REST'
    return (await payload.create({
      collection: 'form-submissions',
      data: { form, submissionData } as never,
      disableTransaction,
      req,
    } as never)) as unknown as { submissionData: { field: string }[] }
  }

  it('is taken where the database opens no transaction', async () => {
    const form = await signUp()
    const sent = await post(
      form.id,
      [
        { field: 'name', value: 'A Visitor' },
        { field: 'consent', value: true },
      ],
      true,
    )
    expect(sent.submissionData.map((answer) => answer.field)).toContain('name')
  })

  const signUp = () =>
    contactForm({
      fields: [
        { blockType: 'text', label: 'Your name', name: 'name', required: true },
        {
          blockType: 'checkbox',
          label: 'I agree to be contacted',
          name: 'consent',
          required: true,
        },
        { blockType: 'textarea', label: 'Message', name: 'message' },
      ],
      routes: [],
    })

  it('keeps only the form’s own fields', async () => {
    const form = await signUp()
    const kept = await post(form.id, [
      { field: 'name', value: 'A Visitor' },
      { field: 'consent', value: 'true' },
      { field: 'made-up', value: 'x' },
    ])
    expect(kept.submissionData.map(({ field }) => field)).toEqual([
      'name',
      'consent',
    ])
  })

  it('refuses a missing required field, the consent box included, and an answer past the size limit', async () => {
    const form = await signUp()
    await expect(
      post(form.id, [{ field: 'name', value: 'A Visitor' }]),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      post(form.id, [
        { field: 'name', value: 'A Visitor' },
        { field: 'consent', value: 'false' },
      ]),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      post(form.id, [
        { field: 'name', value: 'A Visitor' },
        { field: 'consent', value: 'true' },
        { field: 'message', value: 'x'.repeat(20_001) },
      ]),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('holds the limit of submissions per form against a burst of parallel posts', async () => {
    const form = await contactForm({ routes: [] })
    await Promise.allSettled(
      Array.from({ length: 40 }, () =>
        post(form.id, [{ field: 'message', value: 'Hello' }]),
      ),
    )
    const { totalDocs } = await payload.count({
      collection: 'form-submissions',
      overrideAccess: true,
      where: { form: { equals: form.id } },
    })
    expect(totalDocs).toBe(30)
  })
})
