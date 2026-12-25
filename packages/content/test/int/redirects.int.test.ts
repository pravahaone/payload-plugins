import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { AUTOMATIC_CONTEXT } from '../../src/redirects/rules'
import { createRedirects } from '../../src/server/redirects'

// Outside a Next request there is no cache to keep the rules in.
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  unstable_cache: <T>(read: T) => read,
}))

/**
 * Against a real database: a published page that moves leaves a
 * rule from where it was to itself; moving back clears it; a draft leaves
 * nothing; a new page at an old address sweeps the rule; a hand-made rule
 * is never swept and refuses a page the address; a page gone or unpublished
 * takes its rules with it; descendants are followed; and a rule is stored
 * without a locale. A rule is served with the status its type names.
 */

let payload: Payload
const stamp = Date.now().toString(36)

const block = { blockType: 'content', columns: [] }

const page = (
  data: Record<string, unknown>,
  options: { draft?: boolean } = {},
) =>
  payload.create({
    collection: 'pages',
    data: {
      _status: options.draft ? 'draft' : 'published',
      hero: { type: 'none' },
      layout: [block],
      ...data,
    } as never,
    draft: options.draft ?? false,
    overrideAccess: true,
  })

const move = (
  id: number | string,
  data: Record<string, unknown>,
  options: { draft?: boolean } = {},
) =>
  payload.update({
    collection: 'pages',
    data: {
      ...(options.draft ? {} : { _status: 'published' }),
      ...data,
    } as never,
    draft: options.draft ?? false,
    id,
    overrideAccess: true,
  })

type Rule = {
  from: string
  id: number | string
  origin: string
  to: { reference?: { relationTo: string; value: unknown }; type: string }
  type: string
}

const rulesFrom = async (from: string): Promise<Rule[]> =>
  (
    await payload.find({
      collection: 'redirects',
      depth: 0,
      where: { from: { equals: from } },
      overrideAccess: true,
    })
  ).docs as unknown as Rule[]

const rulesTo = async (id: number | string): Promise<Rule[]> =>
  (
    await payload.find({
      collection: 'redirects',
      depth: 0,
      where: { 'to.reference.value': { equals: id } },
      overrideAccess: true,
    })
  ).docs as unknown as Rule[]

const target = (rule: Rule) => {
  const value = rule.to.reference?.value
  return value && typeof value === 'object'
    ? (value as { id: unknown }).id
    : value
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('redirects follow a renamed biography', () => {
  const person = (slug: string, status: 'draft' | 'published') =>
    payload.create({
      collection: 'biographies',
      data: { _status: status, name: slug, slug } as never,
      draft: status === 'draft',
      overrideAccess: true,
    })
  const save = (id: number | string, data: Record<string, unknown>) =>
    payload.update({
      collection: 'biographies',
      data: data as never,
      id,
      overrideAccess: true,
    })

  it('leads from the address it left to its own, and clears the rule when it moves back', async () => {
    const [before, after] = [`ana-${stamp}`, `ana-ruiz-${stamp}`]
    const doc = await person(before, 'published')
    await save(doc.id, { _status: 'published', slug: after })

    const [rule] = await rulesFrom(`/people/${before}`)
    expect(rule).toMatchObject({ origin: 'automatic', type: '307' })
    expect(rule?.to.reference?.relationTo).toBe('biographies')
    expect(target(rule!)).toBe(doc.id)

    // A change of anything else leaves the rule alone.
    await save(doc.id, { _status: 'published', name: 'Ana Ruiz' })
    expect(await rulesTo(doc.id)).toHaveLength(1)

    await save(doc.id, { _status: 'published', slug: before })
    expect(await rulesFrom(`/people/${before}`)).toHaveLength(0)
    expect(await rulesFrom(`/people/${after}`)).toHaveLength(1)
  })

  it('leaves nothing for a draft, nor for one unpublished or deleted', async () => {
    const draft = await person(`draft-${stamp}`, 'draft')
    await payload.update({
      collection: 'biographies',
      data: { slug: `draft-2-${stamp}` } as never,
      draft: true,
      id: draft.id,
      overrideAccess: true,
    })
    expect(await rulesTo(draft.id)).toHaveLength(0)

    const hidden = await person(`hidden-${stamp}`, 'published')
    await save(hidden.id, { _status: 'published', slug: `hidden-2-${stamp}` })
    expect(await rulesTo(hidden.id)).toHaveLength(1)
    await save(hidden.id, { _status: 'draft' })
    expect(await rulesTo(hidden.id)).toHaveLength(0)

    const gone = await person(`gone-${stamp}`, 'published')
    await save(gone.id, { _status: 'published', slug: `gone-2-${stamp}` })
    expect(await rulesTo(gone.id)).toHaveLength(1)
    await payload.delete({
      collection: 'biographies',
      id: gone.id,
      overrideAccess: true,
    })
    expect(await rulesFrom(`/people/gone-${stamp}`)).toHaveLength(0)
  })
})

describe('redirects follow a moved page', () => {
  it('leaves nothing when a page moves away and back', async () => {
    const hub = await page({ title: 'Loop Hub' })
    const leaf = await page({ parent: hub.id, title: 'Loop Leaf' })
    expect(leaf.path).toBe('loop-hub/loop-leaf')

    await move(leaf.id, { slug: 'loop-leaf-2' })
    expect(await rulesFrom('/loop-hub/loop-leaf')).toHaveLength(1)

    await move(leaf.id, { slug: 'loop-leaf' })
    expect(await rulesFrom('/loop-hub/loop-leaf')).toHaveLength(0)
    expect(await rulesTo(leaf.id)).toHaveLength(1)
    expect((await rulesFrom('/loop-hub/loop-leaf-2'))[0]?.origin).toBe(
      'automatic',
    )
  })

  it('points a rule at the page, temporarily, from the address it left, and keeps pointing after a second move', async () => {
    const doc = await page({ title: 'Wanderer' })
    await move(doc.id, { slug: 'wanderer-b' })
    await move(doc.id, { slug: 'wanderer-c' })

    const fromA = await rulesFrom('/wanderer')
    const fromB = await rulesFrom('/wanderer-b')
    expect(fromA).toHaveLength(1)
    expect(fromB).toHaveLength(1)
    for (const rule of [...fromA, ...fromB]) {
      expect(rule.origin).toBe('automatic')
      expect(rule.type).toBe('307')
      expect(rule.to.reference?.relationTo).toBe('pages')
      expect(target(rule)).toBe(doc.id)
    }
  })

  it('leaves nothing for a draft moved about before its first publish', async () => {
    const draft = await page({ title: 'Unseen' }, { draft: true })
    await move(draft.id, { slug: 'unseen-2' }, { draft: true })
    await move(draft.id, { slug: 'unseen-3' }, { draft: true })
    expect(await rulesFrom('/unseen')).toHaveLength(0)
    expect(await rulesFrom('/unseen-2')).toHaveLength(0)
  })

  it('leaves nothing for a draft move over a published page, until it is published', async () => {
    const doc = await page({ title: 'Pending' })
    await move(doc.id, { slug: 'pending-2' }, { draft: true })
    expect(await rulesFrom('/pending')).toHaveLength(0)

    await move(doc.id, { slug: 'pending-2' })
    expect(await rulesFrom('/pending')).toHaveLength(1)
  })

  it('sweeps the rule when a new page is published at the old address', async () => {
    const first = await page({ title: 'Seat' })
    await move(first.id, { slug: 'seat-moved' })
    expect(await rulesFrom('/seat')).toHaveLength(1)

    const second = await page({ slug: 'seat', title: 'Seat Again' })
    expect(second.path).toBe('seat')
    expect(await rulesFrom('/seat')).toHaveLength(0)
  })

  it('never sweeps a hand-made rule: it refuses the page the address, by name, and stands on an address a page leaves', async () => {
    await payload.create({
      collection: 'redirects',
      data: {
        from: '/kept',
        to: { type: 'custom', url: 'https://example.org/kept' },
        type: '308',
      } as never,
      overrideAccess: true,
    })
    const refusal = async (attempt: Promise<unknown>) => {
      try {
        await attempt
      } catch (error) {
        return (error as { data?: { errors?: { message: string }[] } }).data
          ?.errors?.[0]?.message
      }
      return null
    }
    expect(await refusal(page({ slug: 'kept', title: 'Wants Kept' }))).toMatch(
      /redirect from "\/kept" was made by hand/,
    )
    const doc = await page({ title: 'Leaves Kept' })
    expect(await refusal(move(doc.id, { slug: 'kept' }))).toMatch(
      /made by hand/,
    )

    const leaving = await page({ slug: 'kept-too', title: 'Kept Too' })
    await payload.create({
      collection: 'redirects',
      data: {
        from: '/kept-too',
        to: { type: 'custom', url: 'https://example.org/elsewhere' },
        type: '307',
      } as never,
      overrideAccess: true,
    })
    await move(leaving.id, { slug: 'kept-too-moved' })
    const [rule] = await rulesFrom('/kept-too')
    expect(rule?.origin).toBe('editor')
    expect(rule?.to.type).toBe('custom')
  })

  it('takes the automatic rules with a page that is deleted or unpublished', async () => {
    const gone = await page({ title: 'Gone' })
    await move(gone.id, { slug: 'gone-2' })
    expect(await rulesTo(gone.id)).toHaveLength(1)
    await payload.delete({
      collection: 'pages',
      id: gone.id,
      overrideAccess: true,
    })
    expect(await rulesFrom('/gone')).toHaveLength(0)

    const hidden = await page({ title: 'Hidden' })
    await move(hidden.id, { slug: 'hidden-2' })
    expect(await rulesTo(hidden.id)).toHaveLength(1)
    // Unpublished as the platform does it: the status saved, not a draft
    // over the page, which would leave the page live.
    await payload.update({
      collection: 'pages',
      data: { _status: 'draft' } as never,
      id: hidden.id,
      overrideAccess: true,
    })
    expect(await rulesTo(hidden.id)).toHaveLength(0)
  })

  it('follows the published descendants of a moved page, and not the drafts beneath it', async () => {
    const hub = await page({ title: 'Old Hub' })
    const shown = await page({ parent: hub.id, title: 'Shown' })
    const hidden = await page(
      { parent: hub.id, title: 'Hidden Leaf' },
      { draft: true },
    )
    const deep = await page({ parent: shown.id, title: 'Deep' })

    await move(hub.id, { slug: 'new-hub' })

    expect(target((await rulesFrom('/old-hub'))[0]!)).toBe(hub.id)
    expect(target((await rulesFrom('/old-hub/shown'))[0]!)).toBe(shown.id)
    expect(target((await rulesFrom('/old-hub/shown/deep'))[0]!)).toBe(deep.id)
    expect(await rulesFrom('/old-hub/hidden-leaf')).toHaveLength(0)
    expect(await rulesTo(hidden.id)).toHaveLength(0)

    // And back: every rule the move left is cleared.
    await move(hub.id, { slug: 'old-hub' })
    expect(await rulesFrom('/old-hub')).toHaveLength(0)
    expect(await rulesFrom('/old-hub/shown')).toHaveLength(0)
    expect(await rulesFrom('/old-hub/shown/deep')).toHaveLength(0)
  })

  it('makes a rule a person’s once a person changes it, and never sweeps it after', async () => {
    const doc = await page({ title: 'Claimed' })
    await move(doc.id, { slug: 'claimed-2' })
    const [left] = await rulesFrom('/claimed')
    expect(left?.origin).toBe('automatic')

    // An editor makes it permanent from the panel: it is theirs now.
    const claimed = (await payload.update({
      collection: 'redirects',
      data: { type: '308' } as never,
      id: left!.id,
      overrideAccess: true,
    })) as unknown as Rule
    expect(claimed.origin).toBe('editor')

    // So moving back is refused, as any hand-made rule refuses a page.
    const refusal = await move(doc.id, { slug: 'claimed' }).catch(
      (error: { data?: { errors?: { message: string }[] } }) =>
        error.data?.errors?.[0]?.message,
    )
    expect(refusal).toMatch(/made by hand/)
    expect((await rulesFrom('/claimed'))[0]?.type).toBe('308')
  })

  it('lets a person save a rule the plugin left under a module’s path, and no new one there', async () => {
    // A move leaves such a rule: a post that changed kind left its old path.
    const left = (await payload.create({
      collection: 'redirects',
      context: { [AUTOMATIC_CONTEXT]: true },
      data: {
        from: `/posts/left-${stamp}`,
        origin: 'automatic',
        to: { type: 'custom', url: 'https://example.org/moved' },
        type: '307',
      } as never,
      overrideAccess: true,
    })) as unknown as Rule
    expect(left.origin).toBe('automatic')

    const kept = (await payload.update({
      collection: 'redirects',
      data: { type: '308' } as never,
      id: left.id,
      overrideAccess: true,
    })) as unknown as Rule
    expect(kept).toMatchObject({ origin: 'editor', type: '308' })

    const refusal = (data: Record<string, unknown>, id?: number | string) =>
      (id
        ? payload.update({
            collection: 'redirects',
            data,
            id,
            overrideAccess: true,
          } as never)
        : payload.create({
            collection: 'redirects',
            data,
            overrideAccess: true,
          } as never)
      ).then(
        () => 'saved',
        (error: { data?: { errors?: { message: string }[] } }) =>
          error.data?.errors?.[0]?.message,
      )
    expect(await refusal({ from: `/posts/other-${stamp}` }, left.id)).toMatch(
      /reserved by the content module/,
    )
    expect(
      await refusal({
        from: `/posts/new-${stamp}`,
        to: { type: 'custom', url: 'https://example.org/new' },
        type: '307',
      }),
    ).toMatch(/reserved by the content module/)
  })

  it('stores a hand-made rule without its locale prefix', async () => {
    const rule = (await payload.create({
      collection: 'redirects',
      data: {
        from: '/es/visita/',
        to: { type: 'custom', url: 'https://example.org/visit' },
        type: '307',
      } as never,
      overrideAccess: true,
    })) as unknown as Rule
    expect(rule.from).toBe('/visita')
    expect(rule.origin).toBe('editor')
  })
})

describe('a rule is served', () => {
  /** The status and address Next's `redirect` or `permanentRedirect` threw. */
  /** `shown` as a page or post that is found asks: it reads its rules too. */
  const served = async (url: string, shown = false) => {
    const Redirects = createRedirects(async () => payload)
    const thrown = await Redirects({
      disableNotFound: shown,
      locale: 'en',
      url,
    }).then(
      () => undefined,
      (error: { digest?: string }) => error.digest,
    )
    // NEXT_REDIRECT;<replace or push>;<url>;<status>;
    const [, , to, status] = thrown?.split(';') ?? []
    return { status: Number(status), to }
  }

  const rule = (from: string, type: string, to: Record<string, unknown>) =>
    payload.create({
      collection: 'redirects',
      data: { from, to, type } as never,
      overrideAccess: true,
    })

  it('with the status its type names, to a URL', async () => {
    await rule('/donate-now', '308', { type: 'custom', url: '/give' })
    await rule('/hours-old', '307', { type: 'custom', url: '/hours' })

    expect(await served('/en/donate-now')).toEqual({
      status: 308,
      to: '/en/give',
    })
    expect(await served('/en/hours-old')).toEqual({
      status: 307,
      to: '/en/hours',
    })
  })

  it('never back to the path asked for, with a query, a last slash or the site’s address', async () => {
    const mark = Date.now().toString(36)
    // A page at `/spring-fair-…` and a rule from its own path that adds a
    // query to count a flyer's visits: the page is shown, not sent round.
    const fair = await page({ title: `Spring Fair ${mark}` })
    const at = `/${fair.slug}`
    for (const [from, url] of [
      [at, `${at}?ref=flyer`],
      [`/old-slash-${mark}`, `/old-slash-${mark}/`],
      [`/old-full-${mark}`, `${payload.config.serverURL}/old-full-${mark}`],
      [`/old-same-${mark}`, `/old-same-${mark}`],
    ] as const) {
      await rule(from, '307', { type: 'custom', url })
      expect((await served(`/en${from}`, true)).to).toBeUndefined()
      expect((await served(`/en${from}`)).to).toBeUndefined()
    }
    // A rule to the page itself, by reference, is the same.
    const self = await page({ slug: `self-${mark}`, title: `Self ${mark}` })
    await rule(`/self-${mark}`, '308', {
      type: 'reference',
      reference: { relationTo: 'pages', value: self.id },
    })
    expect((await served(`/en/self-${mark}`, true)).to).toBeUndefined()

    // A rule from another path still sends the visitor on.
    await rule(`/fair-flyer-${mark}`, '307', {
      type: 'custom',
      url: `${at}?ref=flyer`,
    })
    expect(await served(`/en/fair-flyer-${mark}`)).toEqual({
      status: 307,
      to: `/en${at}?ref=flyer`,
    })
  })

  it('never into a circle of rules', async () => {
    const mark = Date.now().toString(36)
    const at = (name: string) => `/${name}-${mark}`
    const to = (name: string) => ({ type: 'custom', url: at(name) })
    await rule(at('ring-a'), '307', to('ring-b'))
    await rule(at('ring-b'), '307', to('ring-c'))
    await rule(at('ring-c'), '307', to('ring-a'))
    for (const name of ['ring-a', 'ring-b', 'ring-c']) {
      expect((await served(`/en${at(name)}`)).to, name).toBeUndefined()
      expect((await served(`/en${at(name)}`, true)).to, name).toBeUndefined()
    }

    // By way of a document, whose own address has a rule back.
    const doc = await page({ slug: `ring-doc-${mark}`, title: `Ring ${mark}` })
    await rule(at('ring-in'), '307', {
      type: 'reference',
      reference: { relationTo: 'pages', value: doc.id },
    })
    await rule(at('ring-doc'), '307', to('ring-in'))
    expect((await served(`/en${at('ring-in')}`)).to).toBeUndefined()

    // A chain that ends still sends the visitor on, and so does a rule into
    // a circle it is not part of, which ends there.
    await rule(at('chain-a'), '307', to('chain-b'))
    await rule(at('chain-b'), '307', to('chain-c'))
    expect((await served(`/en${at('chain-a')}`)).to).toBe(`/en${at('chain-b')}`)
    await rule(at('ring-to'), '307', to('ring-b'))
    expect((await served(`/en${at('ring-to')}`)).to).toBe(`/en${at('ring-b')}`)
  })

  it('with the status its type names, to a document', async () => {
    const doc = await page({ title: 'Served Target' })
    const reference = { relationTo: 'pages', value: doc.id }
    await rule('/served-old', '308', { type: 'reference', reference })
    await rule('/served-older', '307', { type: 'reference', reference })

    expect(await served('/en/served-old')).toEqual({
      status: 308,
      to: '/en/served-target',
    })
    expect(await served('/en/served-older')).toEqual({
      status: 307,
      to: '/en/served-target',
    })
  })
})
