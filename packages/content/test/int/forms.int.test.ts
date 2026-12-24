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

  it('replies to a signed-in sender’s account where the form asks no address, unless it records no sender', async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `member-${stamp}@example.org`,
        name: 'A Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const asked = (doNotRecordSender: boolean) =>
      contactForm({
        doNotRecordSender,
        fields: [{ blockType: 'textarea', label: 'Message', name: 'message' }],
        routes: [{ to: [{ email: `office-${stamp}@pravaha.org` }] }],
      })
    const send = async (form: number | string) => {
      sent = []
      await payload.create({
        collection: 'form-submissions',
        data: {
          form,
          submissionData: [{ field: 'message', value: 'Is the hall free?' }],
        } as never,
        overrideAccess: true,
        user: { ...member, collection: 'users' } as never,
      })
      return sent.filter((mail) => mail.subject.startsWith('Form sent'))
    }

    const [notice] = await send((await asked(false)).id)
    expect(notice!.replyTo).toBe(`member-${stamp}@example.org`)
    const [unrecorded] = await send((await asked(true)).id)
    expect(unrecorded!.replyTo).toBeUndefined()
  })

  it('gives no reply address where a signed-in sender left the form’s own email field empty', async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `silent-${stamp}@example.org`,
        name: 'A Silent Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const form = await contactForm({ doNotRecordSender: false })
    for (const answers of [[{ field: 'email', value: '' }], []]) {
      sent = []
      await payload.create({
        collection: 'form-submissions',
        data: {
          form: form.id,
          submissionData: [
            ...answers,
            { field: 'message', value: 'Please do not write back.' },
          ],
        } as never,
        overrideAccess: true,
        user: { ...member, collection: 'users' } as never,
      })
      const [notice] = sent.filter((mail) =>
        mail.subject.startsWith('Form sent'),
      )
      expect(notice!.to).toBe(`office-${stamp}@pravaha.org`)
      expect(notice!.replyTo).toBeUndefined()
    }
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

describe('what the public may read of a form', () => {
  it('leaves out its routes and the addresses its mail goes to', async () => {
    const form = await contactForm({
      emails: [
        {
          emailTo: `staff-${stamp}@pravaha.org`,
          message: text('A new message.'),
          subject: 'Contact',
        },
      ],
    })
    const holder = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'formBlock', form: form.id }],
        title: `Contact page ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const asPublic = { depth: 1, overrideAccess: false } as const
    const read = [
      await payload.findByID({ collection: 'forms', id: form.id, ...asPublic }),
      ...(
        (await payload.findByID({
          collection: 'pages',
          id: holder.id,
          ...asPublic,
        })) as unknown as { layout: { form: unknown }[] }
      ).layout.map((block) => block.form),
    ]
    expect(read).toHaveLength(2)
    for (const shown of read) {
      expect(shown).toMatchObject({ id: form.id })
      // Payload gives a list the reader may not see as empty, or leaves it out.
      const { emails, routes } = shown as { emails?: unknown; routes?: unknown }
      expect([routes ?? [], emails ?? []]).toEqual([[], []])
      expect(JSON.stringify(shown)).not.toContain('@pravaha.org')
    }
    // Staff see both, so the test reads what the public is denied.
    const staff = await payload.findByID({
      collection: 'forms',
      id: form.id,
      overrideAccess: true,
    })
    expect(staff.routes).toHaveLength(2)
    expect(staff.emails).toHaveLength(1)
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

  it('lets the page that draws a form read that it records no sender', async () => {
    const unrecorded = await contactForm({
      doNotRecordSender: true,
      routes: [],
    })
    // As the page reads it: the public, with no account.
    const drawn = (await payload.findByID({
      collection: 'forms',
      id: unrecorded.id,
      overrideAccess: false,
    })) as { doNotRecordSender?: boolean | null; keepFor?: unknown }
    expect(drawn.doNotRecordSender).toBe(true)
    // What staff alone decide stays theirs.
    expect(drawn.keepFor).toBeUndefined()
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

  it('takes a select answer only as one of its options’ values, or empty', async () => {
    const form = await contactForm()
    const asking = (topic: string) => [
      { field: 'name', value: 'A Visitor' },
      { field: 'email', value: `visitor-${stamp}@pravaha.org` },
      { field: 'topic', value: topic },
    ]
    await expect(post(form.id, asking('lottery'))).rejects.toMatchObject({
      status: 400,
    })
    await expect(post(form.id, asking('Books'))).rejects.toMatchObject({
      status: 400,
    })
    for (const topic of ['books', '']) {
      const kept = await post(form.id, asking(topic))
      expect(kept.submissionData.map(({ field }) => field)).toContain('topic')
    }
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
