import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Field, type Payload } from 'payload'
import { fieldAffectsData, fieldIsPresentationalOnly } from 'payload/shared'

import type { fakeProvider } from '../../dev/provider'
import config from '../../dev/standalone.config'
import { getTranslateOptions } from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: it keeps
 * the site's own collection and global in sync between locales, fills an
 * empty locale from the one the document was written in through the
 * site's vendor, leaves what is already there alone, and registers
 * nothing with a platform that is not there.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** Runs the queue until nothing is pending. */
const runAllJobs = async () => {
  for (let round = 0; round < 5; round += 1) {
    const { noJobsRemaining } = await payload.jobs.run({
      allQueues: true,
      overrideAccess: true,
    })
    if (noJobsRemaining) return
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('translatePlugin() without pravaha()', () => {
  it('boots with no Pravaha registry on the config, holding the options it was given', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
    const options = getTranslateOptions(payload)
    expect(Object.keys(options.collections)).toEqual(['articles', 'notices'])
    expect(Object.keys(options.globals)).toEqual(['banner'])
    expect(options.provider?.name).toBe('fake')
  })

  it('adds the sync fields to the collection and the global the app named', () => {
    // The review notice is a `ui` field.
    const names = (fields: Field[]) =>
      fields.map((field) =>
        fieldAffectsData(field) || fieldIsPresentationalOnly(field)
          ? field.name
          : undefined,
      )
    expect(names(payload.collections.articles!.config.fields)).toEqual(
      expect.arrayContaining([
        'sourceLocale',
        'sourceUpdatedAt',
        'localeUpdatedAt',
        'needsReviewNotice',
      ]),
    )
    expect(names(payload.globals.config[0]!.fields)).toEqual(
      expect.arrayContaining([
        'sourceLocale',
        'sourceUpdatedAt',
        'localeUpdatedAt',
      ]),
    )
  })

  it('stamps the source on a default-locale save, fills every localized leaf of the empty locale from it, and leaves a filled one alone', async () => {
    const paragraph = (text: string) => ({
      children: [
        {
          detail: 0,
          format: 0,
          mode: 'normal',
          style: '',
          text,
          type: 'text',
          version: 1,
        },
      ],
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'paragraph',
      version: 1,
    })
    const created = (await payload.create({
      collection: 'articles',
      data: {
        body: {
          root: {
            children: [
              paragraph('Body text'),
              {
                ...paragraph('Come '),
                children: [
                  paragraph('Come ').children[0],
                  { ...paragraph('early').children[0], format: 1 },
                ],
              },
              {
                fields: {
                  anchor: 'top',
                  blockType: 'aside',
                  heading: 'Aside heading',
                },
                format: '',
                type: 'block',
                version: 2,
              },
            ],
            direction: 'ltr',
            format: '',
            indent: 0,
            type: 'root',
            version: 1,
          },
        },
        extra: { note: 'A note' },
        links: [{ label: 'Home', url: 'https://example.test' }],
        meta: { caption: 'A caption', code: 'C-1' },
        reference: `art-${stamp}`,
        summary: 'Two lines',
        tags: [{ word: 'one' }, { word: 'two' }],
        title: 'Hello',
      },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string; sourceUpdatedAt?: string }
    expect(created.sourceUpdatedAt).toBeTruthy()

    const provider = getTranslateOptions(payload).provider as ReturnType<
      typeof fakeProvider
    >
    const requestsBefore = provider.requests
    await runAllJobs()
    // Every text the locale needed, in one request.
    expect(provider.requests - requestsBefore).toBe(1)
    expect(provider.calls).toContain('⟦0⟧Come ⟦1⟧early')
    const fr = (await payload.findByID({
      collection: 'articles',
      fallbackLocale: false,
      id: created.id,
      locale: 'fr',
      overrideAccess: true,
    })) as {
      body?: {
        root: {
          children: {
            children?: { text?: string }[]
            fields?: Record<string, unknown>
          }[]
        }
      }
      extra?: { note?: string }
      links?: { label?: string; url?: string }[]
      localeUpdatedAt?: string
      meta?: { caption?: string; code?: string }
      reference?: string
      summary?: string
      tags?: { word?: string }[]
      title?: string
    }
    // Plain leaves, and a leaf inside a shared group and a shared array's row.
    expect(fr.title).toBe('HELLO [fr]')
    expect(fr.summary).toBe('TWO LINES [fr]')
    expect(fr.meta?.caption).toBe('A CAPTION [fr]')
    expect(fr.links?.[0]?.label).toBe('HOME [fr]')
    // What is not localized is shared and untouched.
    expect(fr.reference).toBe(`art-${stamp}`)
    expect(fr.meta?.code).toBe('C-1')
    expect(fr.links?.[0]?.url).toBe('https://example.test')
    // A localized array is filled whole; a named tab like a group.
    expect(fr.tags?.map((tag) => tag.word)).toEqual(['ONE [fr]', 'TWO [fr]'])
    expect(fr.extra?.note).toBe('A NOTE [fr]')
    // Rich text: the text nodes, and the embedded block's own localized field
    // through the adapter's `getSubFields`; its other field kept.
    const [text, formatted, block] = fr.body!.root.children
    expect(text!.children?.[0]?.text).toBe('BODY TEXT [fr]')
    // A sentence with a bold word went as one text; each piece has its part.
    expect(formatted!.children?.map((node) => node.text)).toEqual([
      'COME ',
      'EARLY [fr]',
    ])
    expect(block!.fields?.heading).toBe('ASIDE HEADING [fr]')
    expect(block!.fields?.anchor).toBe('top')
    // The job's own write stamps the locale as synced.
    expect(fr.localeUpdatedAt).toBeTruthy()

    // A person's edit in that locale is never translated over.
    await payload.update({
      collection: 'articles',
      data: { title: 'Bonjour' },
      id: created.id,
      locale: 'fr',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'articles',
      data: { title: 'Hello again' },
      id: created.id,
      locale: 'en',
      overrideAccess: true,
    })
    await runAllJobs()
    const again = (await payload.findByID({
      collection: 'articles',
      fallbackLocale: false,
      id: created.id,
      locale: 'fr',
      overrideAccess: true,
    })) as { title?: string }
    expect(again.title).toBe('Bonjour')
  })

  it('keeps a collection marked `translate: false` in sync and translates nothing of it', async () => {
    const notice = (await payload.create({
      collection: 'notices',
      data: { text: 'Closed on Monday' },
      locale: 'en',
      overrideAccess: true,
    })) as { id: string; sourceUpdatedAt?: string }
    expect(notice.sourceUpdatedAt).toBeTruthy()
    await runAllJobs()
    const fr = (await payload.findByID({
      collection: 'notices',
      fallbackLocale: false,
      id: notice.id,
      locale: 'fr',
      overrideAccess: true,
    })) as { text?: string | null }
    expect(fr.text ?? null).toBeNull()
  })

  it('does the same for the global', async () => {
    await payload.updateGlobal({
      data: { message: 'Open today' },
      locale: 'en',
      overrideAccess: true,
      slug: 'banner',
    })
    await runAllJobs()
    const fr = (await payload.findGlobal({
      fallbackLocale: false,
      locale: 'fr',
      overrideAccess: true,
      slug: 'banner',
    })) as { message?: string }
    expect(fr.message).toBe('OPEN TODAY [fr]')
  })
})
