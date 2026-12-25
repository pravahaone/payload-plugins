import { describe, expect, it } from 'vitest'

import {
  isRichTextValue,
  getNodeText,
  getUnrenderedBlockTypes,
} from '@pravahaone/payload-messaging/email'

import { buildDigestBody, buildExcerpt } from '../src/digests/build-digest-body'
import {
  getDigestWindow,
  getLatestDigestSlot,
} from '../src/digests/digest-schedule'

const schedule = { hour: 7, weekday: 1 }
const at = (iso: string) => new Date(iso)

describe('getLatestDigestSlot', () => {
  it('is the hour on the site’s clock, on the weekday for a weekly digest', () => {
    // Wednesday 16 September 2026.
    expect(
      getLatestDigestSlot('daily', at('2026-09-16T10:00:00Z'), schedule, 'UTC'),
    ).toEqual(at('2026-09-16T07:00:00Z'))
    expect(
      getLatestDigestSlot('daily', at('2026-09-16T06:59:00Z'), schedule, 'UTC'),
    ).toEqual(at('2026-09-15T07:00:00Z'))
    expect(
      getLatestDigestSlot(
        'weekly',
        at('2026-09-16T10:00:00Z'),
        schedule,
        'UTC',
      ),
    ).toEqual(at('2026-09-14T07:00:00Z'))
  })

  it('follows the zone, its clock changes and a half-hour offset included', () => {
    // 07:00 in Chicago: 12:00 UTC in summer, 13:00 UTC in winter.
    expect(
      getLatestDigestSlot(
        'daily',
        at('2026-09-16T20:00:00Z'),
        schedule,
        'America/Chicago',
      ),
    ).toEqual(at('2026-09-16T12:00:00Z'))
    expect(
      getLatestDigestSlot(
        'daily',
        at('2026-12-16T20:00:00Z'),
        schedule,
        'America/Chicago',
      ),
    ).toEqual(at('2026-12-16T13:00:00Z'))
    // The clocks went back at 02:00 on 1 November: that day's 07:00 is
    // 13:00 UTC, and at 12:30 UTC the next day it is still the latest.
    expect(
      getLatestDigestSlot(
        'daily',
        at('2026-11-02T12:30:00Z'),
        schedule,
        'America/Chicago',
      ),
    ).toEqual(at('2026-11-01T13:00:00Z'))
    expect(
      getLatestDigestSlot(
        'daily',
        at('2026-09-16T02:00:00Z'),
        schedule,
        'Asia/Kolkata',
      ),
    ).toEqual(at('2026-09-16T01:30:00Z'))
  })
})

describe('getDigestWindow', () => {
  it('is none for a tag that mails at once, or a slot a digest already holds', () => {
    expect(
      getDigestWindow(
        'immediate',
        null,
        at('2026-09-16T10:00:00Z'),
        schedule,
        'UTC',
      ),
    ).toBeNull()
    expect(
      getDigestWindow(
        'daily',
        at('2026-09-16T07:00:20Z'),
        at('2026-09-16T11:00:00Z'),
        schedule,
        'UTC',
      ),
    ).toBeNull()
  })

  it('leaves what came after a quiet slot to the next slot, not the next run', () => {
    // Monday's digest went at 07:00; nothing came by Tuesday 07:00.
    const monday = at('2026-09-14T07:00:20Z')
    const tuesday = getDigestWindow(
      'daily',
      monday,
      at('2026-09-15T11:00:00Z'),
      schedule,
      'UTC',
    )
    expect(tuesday).toEqual({
      from: at('2026-09-14T07:00:00Z'),
      to: at('2026-09-15T07:00:00Z'),
    })
    // A post at 10:00 Tuesday is after that slot, so Wednesday's collects it.
    expect(
      getDigestWindow(
        'daily',
        monday,
        at('2026-09-16T07:30:00Z'),
        schedule,
        'UTC',
      ),
    ).toEqual({
      from: at('2026-09-14T07:00:00Z'),
      to: at('2026-09-16T07:00:00Z'),
    })
  })

  it('collects a weekly tag’s week, and a first digest the period before its slot', () => {
    expect(
      getDigestWindow(
        'weekly',
        at('2026-09-14T07:01:00Z'),
        at('2026-09-23T09:00:00Z'),
        schedule,
        'UTC',
      ),
    ).toEqual({
      from: at('2026-09-14T07:00:00Z'),
      to: at('2026-09-21T07:00:00Z'),
    })
    expect(
      getDigestWindow(
        'daily',
        null,
        at('2026-09-16T10:00:00Z'),
        schedule,
        'UTC',
      ),
    ).toEqual({
      from: at('2026-09-15T07:00:00Z'),
      to: at('2026-09-16T07:00:00Z'),
    })
  })
})

const body = (...paragraphs: string[]) => ({
  root: {
    children: paragraphs.map((text) => ({
      children: [{ format: 0, text, type: 'text' }],
      type: 'paragraph',
    })),
    type: 'root',
  },
})

describe('the digest body', () => {
  it('lists each item under a linked heading with its excerpt and a way to the page', () => {
    const composed = buildDigestBody(
      [
        {
          body: body('First words.', 'More.'),
          excerpt: 'First words.',
          title: 'One',
          url: 'https://site.example/en/posts/one',
        },
        { body: body('Only by mail.'), title: 'Two' },
      ],
      'Read more',
    )
    expect(isRichTextValue(composed)).toBe(true)
    const nodes = composed.root.children
    expect(nodes.map((node) => node.type)).toEqual([
      'heading',
      'paragraph',
      'paragraph',
      'horizontalrule',
      'heading',
      'paragraph',
    ])
    expect(nodes[0]!.type === 'heading' && nodes[0]!.children[0]?.type).toBe(
      'link',
    )
    expect(getNodeText(nodes[0]!)).toBe('One')
    expect(getNodeText(nodes[2]!)).toBe('Read more')
    // An email-only item has no link; its body is inlined.
    expect(nodes[4]!.type === 'heading' && nodes[4]!.children[0]?.type).toBe(
      'text',
    )
    expect(getNodeText(nodes[5]!)).toBe('Only by mail.')
  })

  it('gives an email-only item with a block the mail cannot draw its excerpt, so the digest still goes', () => {
    const withBlock = body('Opening words.')
    withBlock.root.children.push({
      fields: { blockType: 'chart', id: 'c1' },
      format: '',
      type: 'block',
      version: 2,
    } as never)
    const composed = buildDigestBody(
      [{ body: withBlock, excerpt: 'Opening words.', title: 'Charted' }],
      'Read more',
      {},
    )
    expect(getUnrenderedBlockTypes(composed, {})).toEqual([])
    expect(composed.root.children.map((node) => node.type)).toEqual([
      'heading',
      'paragraph',
    ])
    expect(getNodeText(composed.root.children[1]!)).toBe('Opening words.')
  })

  it('takes the first paragraph as the excerpt, shortened', () => {
    expect(buildExcerpt(body('', 'A start.', 'Not this.'))).toBe('A start.')
    expect(buildExcerpt(body('x'.repeat(300)), 20)).toBe(`${'x'.repeat(19)}…`)
    expect(buildExcerpt('nope')).toBeUndefined()
  })

  it('takes an excerpt without the words of a footnote', () => {
    const cited = body('The claim')
    ;(cited.root.children[0] as { children: object[] }).children.push(
      {
        fields: { blockType: 'footnote', note: body('A source.') },
        type: 'inlineBlock',
      },
      { text: ' goes on.', type: 'text' },
    )
    expect(buildExcerpt(cited)).toBe('The claim goes on.')
  })
})
