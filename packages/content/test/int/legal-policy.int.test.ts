import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { buildLegalBodyFromTemplate } from '../../src'
import { checkLegalDocuments } from '../../src/legal/check'
import { legalNudges } from '../../src/legal/nudges'
import { refreshLegalDocuments } from '../../src/legal/refresh'
import {
  getCoveredFeatures,
  getStatedValues,
  getUnfinished,
} from '../../src/legal/values'

/**
 * A legal document's text against a real database: the values it states,
 * filled from the configuration at each save and held by the published
 * text when a setting moves; the feature tags the check reads coverage
 * from; the refusal to publish a text that is not finished; the hourly
 * refresh that drafts the values anew and mails once; and the dashboard's
 * nudges. The dev config declares a value and a feature read from the
 * environment, so a test can move them.
 */

let payload: Payload
let keeper: unknown
let outsider: unknown
const created: (number | string)[] = []

beforeAll(async () => {
  payload = await getPayload({ config })
  const user = (role: string, name: string) =>
    payload.create({
      collection: 'users',
      data: {
        email: `legal-${name}-${Date.now().toString(36)}@example.test`,
        grants: [{ note: 'test', role }],
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
  keeper = await user('content:administrator', 'keeper')
  outsider = await user('content:author', 'outsider')
})

afterEach(async () => {
  delete process.env.DEVSITE_WINDOW_DAYS
  delete process.env.DEVSITE_MAILING
  while (created.length > 0) {
    await payload.delete({
      collection: 'legal-documents',
      id: created.pop()!,
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** A legal document from a starting text, published unless `draft`. */
const write = async (
  type: string,
  markdown: string,
  { draft = false }: { draft?: boolean } = {},
) => {
  const doc = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: draft ? 'draft' : 'published',
      body: (await buildLegalBodyFromTemplate(payload, markdown)) as never,
      effectiveDate: new Date().toISOString(),
      slug: `${type}-${Date.now().toString(36)}`,
      title: `A ${type} document`,
      type: type as never,
      version: '1.0',
    },
    draft,
    overrideAccess: true,
  })
  created.push(doc.id)
  return doc
}

/** A refusal of the body, its message matching `message`. */
const refused = (message: RegExp) => ({
  data: {
    errors: [
      expect.objectContaining({
        message: expect.stringMatching(message),
        path: 'body',
      }),
    ],
  },
})

/** Calls one of the collection's endpoints as `user`. */
const call = async (path: string, user: unknown, query: string) => {
  const endpoints = payload.collections['legal-documents']!.config.endpoints
  const found = (endpoints || []).find((each) => each.path === path)!
  const req = await createPayloadRequest({
    payload,
    urlSuffix: `?${query}`,
    user: user as never,
  })
  return (await found.handler(req)) as Response
}

describe('a legal value', () => {
  it('is filled from the configuration when the document is saved, and kept by the published text when the setting moves', async () => {
    process.env.DEVSITE_WINDOW_DAYS = '30'
    const terms = await write(
      'terms',
      'We keep a closed thing for <legalValue name="devsiteWindowDays"/> days.',
    )
    expect(getStatedValues(terms.body)).toEqual([
      { name: 'devsiteWindowDays', value: '30' },
    ])

    process.env.DEVSITE_WINDOW_DAYS = '14'
    const [check] = await checkLegalDocuments(payload, { id: terms.id })
    expect(check!.moved).toEqual([
      { locales: ['en'], name: 'devsiteWindowDays', now: '14', stated: '30' },
    ])
    expect(check!.refreshed).toBe(false)

    // Publishing again states what the configuration decides now.
    const saved = await payload.update({
      collection: 'legal-documents',
      data: { title: 'A terms document, published again' },
      id: terms.id,
      overrideAccess: true,
    })
    expect(getStatedValues(saved.body)).toEqual([
      { name: 'devsiteWindowDays', value: '14' },
    ])
  })
})

describe('a value that cannot be read', () => {
  it('is left as the text states it, never taken for a setting gone', async () => {
    process.env.DEVSITE_WINDOW_DAYS = '30'
    const terms = await write(
      'terms',
      'We keep a closed thing for <legalValue name="devsiteWindowDays"/> days.',
    )
    process.env.DEVSITE_WINDOW_DAYS = 'unreadable'
    const saved = await payload.update({
      collection: 'legal-documents',
      data: { title: 'A terms document, saved while unreadable' },
      id: terms.id,
      overrideAccess: true,
    })
    expect(getStatedValues(saved.body)).toEqual([
      { name: 'devsiteWindowDays', value: '30' },
    ])
    const [check] = await checkLegalDocuments(payload, { id: terms.id })
    expect(check!.moved).toEqual([])
  })
})

describe('a starting text', () => {
  it('keeps a feature’s lines only where it is on, and fills the values it can', async () => {
    const markdown = [
      'Always said.',
      '',
      '<legalFeature feature="devsiteMailing"/>Said only with the mailing.',
      '',
      'Kept for <legalValue name="devsiteWindowDays"/> days, at <legalValue name="postalAddress" value="[postal address]"/>.',
    ].join('\n')
    const off = await buildLegalBodyFromTemplate(payload, markdown)
    expect(getCoveredFeatures(off)).toEqual(new Set())
    expect(JSON.stringify(off)).not.toContain('Said only with the mailing')

    process.env.DEVSITE_MAILING = 'on'
    const on = await buildLegalBodyFromTemplate(
      payload,
      markdown,
      new Map([['postalAddress', '1 Long Lane']]),
    )
    expect(getCoveredFeatures(on)).toEqual(new Set(['devsiteMailing']))
    expect(getStatedValues(on)).toEqual([
      { name: 'devsiteWindowDays', value: '30' },
      { name: 'postalAddress', value: '1 Long Lane' },
    ])
  })
})

describe('publishing', () => {
  it('⚠️ is REFUSED while the text holds a placeholder or an unfilled value; a draft saves as it is, and each language publishes on its own', async () => {
    const draft = await write(
      'privacy',
      '<legalPlaceholder note="Finish me."/>\n\nWrite to <legalValue name="postalAddress" value="[postal address]"/>.',
      { draft: true },
    )
    expect(getUnfinished(draft.body)).toEqual({
      placeholder: true,
      unfilled: ['postalAddress'],
    })
    await expect(
      payload.update({
        collection: 'legal-documents',
        data: { _status: 'published' },
        id: draft.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject(refused(/placeholder.*postalAddress/))

    // A Spanish draft still a starting text keeps nothing from English.
    await payload.update({
      collection: 'legal-documents',
      data: {
        body: (await buildLegalBodyFromTemplate(
          payload,
          '<legalPlaceholder note="Termíname."/>\n\nEscríbanos.',
        )) as never,
        title: 'Un documento',
      },
      draft: true,
      id: draft.id,
      locale: 'es',
      overrideAccess: true,
    })
    const published = await payload.update({
      collection: 'legal-documents',
      data: {
        _status: 'published',
        body: (await buildLegalBodyFromTemplate(
          payload,
          'Write to <legalValue name="postalAddress" value="1 Long Lane"/>.',
        )) as never,
      },
      id: draft.id,
      locale: 'en',
      overrideAccess: true,
    })
    expect(published._status).toBe('published')
    await expect(
      payload.update({
        collection: 'legal-documents',
        data: { _status: 'published' },
        id: draft.id,
        locale: 'es',
        overrideAccess: true,
      }),
    ).rejects.toMatchObject(refused(/placeholder/))
  })

  it('⚠️ checks EVERY language when the admin publishes all of them', async () => {
    const draft = await write('privacy', 'Our policy.', { draft: true })
    await payload.update({
      collection: 'legal-documents',
      data: {
        body: (await buildLegalBodyFromTemplate(
          payload,
          '<legalPlaceholder note="Termíname."/>\n\nNuestra política.',
        )) as never,
        title: 'Una política',
      },
      draft: true,
      id: draft.id,
      locale: 'es',
      overrideAccess: true,
    })
    // What "Publish all locales" sends.
    const req = await createPayloadRequest({
      payload,
      req: { query: { publishAllLocales: 'true' } },
    })
    await expect(
      payload.update({
        collection: 'legal-documents',
        data: { _status: 'published' },
        id: draft.id,
        locale: 'en',
        overrideAccess: true,
        publishAllLocales: true,
        req,
      }),
    ).rejects.toMatchObject(refused(/placeholder \(es\)/))
  })
})

describe('the check', () => {
  it('reads coverage from the feature tags, and tells only whoever keeps the legal text', async () => {
    process.env.DEVSITE_MAILING = 'on'
    const uncovered = async (id: number | string) =>
      (await checkLegalDocuments(payload, { id }))[0]!.features.uncovered.map(
        ({ name }) => name,
      )
    const privacy = await write('privacy', 'Nothing about mail.')
    expect(await uncovered(privacy.id)).toContain('devsiteMailing')
    // A feature names the privacy policy unless it says otherwise.
    const cookies = await write('cookies', 'Nothing about mail.')
    expect(await uncovered(cookies.id)).not.toContain('devsiteMailing')

    await payload.update({
      collection: 'legal-documents',
      data: {
        body: (await buildLegalBodyFromTemplate(
          payload,
          '<legalFeature feature="devsiteMailing"/>We send a mailing.',
        )) as never,
      },
      id: privacy.id,
      overrideAccess: true,
    })
    expect(await uncovered(privacy.id)).not.toContain('devsiteMailing')

    process.env.DEVSITE_MAILING = 'off'
    const [check] = await checkLegalDocuments(payload, { id: privacy.id })
    expect(check!.features.dropped).toEqual([
      { locales: ['en'], name: 'devsiteMailing' },
    ])

    expect(
      await (await call('/policy-check', outsider, `id=${privacy.id}`)).json(),
    ).toEqual({ documents: [], keeps: false })
    const answer = (await (
      await call('/policy-check', keeper, `id=${privacy.id}`)
    ).json()) as { documents: { features: { dropped: unknown[] } }[] }
    expect(answer.documents[0]!.features.dropped).toEqual([
      {
        label: 'The dev site’s mailing',
        locales: ['en'],
        name: 'devsiteMailing',
      },
    ])
  })
})

describe('the hourly refresh', () => {
  it('drafts a moved value anew without publishing it, and mails once for the same findings', async () => {
    process.env.DEVSITE_WINDOW_DAYS = '30'
    const terms = await write(
      'terms',
      'We keep a closed thing for <legalValue name="devsiteWindowDays"/> days.',
    )
    process.env.DEVSITE_WINDOW_DAYS = '14'
    const req = await createPayloadRequest({ payload })

    expect(await refreshLegalDocuments(req)).toEqual({ drafted: 1, told: 1 })
    const draft = await payload.findByID({
      collection: 'legal-documents',
      draft: true,
      id: terms.id,
      overrideAccess: true,
    })
    expect(draft._status).toBe('draft')
    expect(getStatedValues(draft.body)).toEqual([
      { name: 'devsiteWindowDays', value: '14' },
    ])
    const published = await payload.findByID({
      collection: 'legal-documents',
      id: terms.id,
      overrideAccess: true,
    })
    expect(getStatedValues(published.body)).toEqual([
      { name: 'devsiteWindowDays', value: '30' },
    ])
    const [check] = await checkLegalDocuments(payload, { id: terms.id })
    expect(check!.refreshed).toBe(true)

    // Run again: nothing new to draft, and nothing new to tell.
    expect(await refreshLegalDocuments(req)).toEqual({ drafted: 0, told: 0 })
  })
})

describe('the dashboard', () => {
  it('asks whoever keeps the legal text to publish each document, and says what keeps a draft from it', async () => {
    const draft = await write(
      'terms',
      '<legalPlaceholder note="Finish me."/>\n\nOur terms.',
      { draft: true },
    )
    const req = await createPayloadRequest({ payload })
    expect(legalNudges.for({ payload, user: outsider as never })).toBe(false)
    expect(legalNudges.for({ payload, user: keeper as never })).toBe(true)
    const nudges = await legalNudges.nudges({
      i18n: req.i18n as never,
      payload,
    })
    const terms = nudges.find((nudge) => nudge.id === 'publish-terms')!
    expect(terms).toMatchObject({
      done: false,
      href: `/collections/legal-documents/${String(draft.id)}`,
      kind: 'step',
    })
    expect(terms.details!.join(' ')).toMatch(/placeholder/)
    expect(
      nudges.find((nudge) => nudge.id === 'publish-privacy'),
    ).toMatchObject({ done: false, href: '/collections/legal-documents' })
  })
})
