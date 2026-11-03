import { describe, expect, it } from 'vitest'

import {
  isRichTextValue,
  textOf,
  unrenderedBlockTypes,
} from '@pravahaone/payload-messaging/email'

import { composeDigestBody, excerptOf } from '../src/digests/compose'
import { digestDueAt, digestPeriodMs } from '../src/digests/schedule'

const schedule = { hour: 6, weekday: 1 }
const at = (iso: string) => new Date(iso)

describe('digestDueAt', () => {
  it('is never for a tag that mails immediately, and now for a tag with no digest yet', () => {
    expect(digestDueAt('immediate', null, schedule)).toBeNull()
    expect(digestDueAt('daily', null, schedule)).toEqual(new Date(0))
  })

  it('is the next slot after the last digest, whenever the run comes', () => {
    // Issued at 06:00: due the next day at 06:00, not an hour later.
    expect(digestDueAt('daily', at('2026-09-16T06:00:10Z'), schedule)).toEqual(
      at('2026-09-17T06:00:00Z'),
    )
    // Issued late, at 15:00 after a missed morning: still due next morning.
    expect(digestDueAt('daily', at('2026-09-16T15:00:00Z'), schedule)).toEqual(
      at('2026-09-17T06:00:00Z'),
    )
    // Weekly: the next Monday at 06:00 after a Monday send.
    expect(digestDueAt('weekly', at('2026-09-14T06:00:00Z'), schedule)).toEqual(
      at('2026-09-21T06:00:00Z'),
    )
    expect(digestDueAt('weekly', at('2026-09-16T12:00:00Z'), schedule)).toEqual(
      at('2026-09-21T06:00:00Z'),
    )
  })

  it('collects a day or a week behind a first digest', () => {
    expect(digestPeriodMs('daily')).toBe(86_400_000)
    expect(digestPeriodMs('weekly')).toBe(7 * 86_400_000)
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
    const composed = composeDigestBody(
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
    expect(textOf(nodes[0]!)).toBe('One')
    expect(textOf(nodes[2]!)).toBe('Read more')
    // An email-only item has no link; its body is inlined.
    expect(nodes[4]!.type === 'heading' && nodes[4]!.children[0]?.type).toBe(
      'text',
    )
    expect(textOf(nodes[5]!)).toBe('Only by mail.')
  })

  it('gives an email-only item with a block the mail cannot draw its excerpt, so the digest still goes', () => {
    const withBlock = body('Opening words.')
    withBlock.root.children.push({
      fields: { blockType: 'chart', id: 'c1' },
      format: '',
      type: 'block',
      version: 2,
    } as never)
    const composed = composeDigestBody(
      [{ body: withBlock, excerpt: 'Opening words.', title: 'Charted' }],
      'Read more',
      {},
    )
    expect(unrenderedBlockTypes(composed, {})).toEqual([])
    expect(composed.root.children.map((node) => node.type)).toEqual([
      'heading',
      'paragraph',
    ])
    expect(textOf(composed.root.children[1]!)).toBe('Opening words.')
  })

  it('takes the first paragraph as the excerpt, shortened', () => {
    expect(excerptOf(body('', 'A start.', 'Not this.'))).toBe('A start.')
    expect(excerptOf(body('x'.repeat(300)), 20)).toBe(`${'x'.repeat(19)}…`)
    expect(excerptOf('nope')).toBeUndefined()
  })
})
