import { describe, expect, it } from 'vitest'

import { buildEntryDescription } from '../src/lib/entry-description'
import { buildIcsCalendar } from '../src/lib/ics'

const URL = 'https://site.example/en/events/a-talk'

/** A rich text of paragraphs, the first word of each in bold. */
const richText = (...paragraphs: string[]) =>
  ({
    root: {
      children: paragraphs.map((words) => {
        const [first, ...rest] = words.split(' ')
        return {
          children: [
            { format: 1, text: first, type: 'text', version: 1 },
            { format: 0, text: ` ${rest.join(' ')}`, type: 'text', version: 1 },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          type: 'paragraph',
          version: 1,
        }
      }),
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  }) as never

describe("the description of an event's calendar entries", () => {
  it('is the plain text of the event, then the address of its page', () => {
    expect(
      buildEntryDescription(richText('Come early.', 'Bring tea.'), URL, 'en'),
    ).toBe(`Come early.\n\nBring tea.\n\n${URL}`)
  })

  it('is the address alone where the event has no description', () => {
    expect(buildEntryDescription(null, URL, 'en')).toBe(URL)
    expect(buildEntryDescription(richText(' '), URL, 'en')).toBe(URL)
  })

  it('is cut between words at 300 characters, and only then has an ellipsis', () => {
    const cut = (text: string, locale = 'en') =>
      buildEntryDescription(richText(text), URL, locale).split('\n\n')[0]!
    const whole = `${'word '.repeat(59)}words`
    expect(whole).toHaveLength(300)
    expect(cut(whole)).toBe(whole)
    const long = cut(`${whole} more`)
    expect(long.length).toBeLessThanOrEqual(300)
    expect(long).toBe(`${'word '.repeat(59).trimEnd()}…`)
    // A script that writes no spaces is cut too.
    const chinese = cut('我们一起学习'.repeat(80), 'zh')
    expect(chinese.length).toBeGreaterThan(290)
    expect(chinese.length).toBeLessThanOrEqual(300)
    expect(chinese.endsWith('…')).toBe(true)
  })

  it('is escaped as the calendar asks of a text', () => {
    const ics = buildIcsCalendar({
      entries: [
        {
          description: buildEntryDescription(
            richText('Tea, cake; talk', 'Then home'),
            URL,
            'en',
          ),
          end: '2026-10-01T17:00:00.000Z',
          start: '2026-10-01T15:00:00.000Z',
          summary: 'A talk',
          uid: 'event-1-session-1@site',
        },
      ],
    })
    expect(ics.replace(/\r\n /g, '')).toContain(
      `DESCRIPTION:Tea\\, cake\\; talk\\n\\nThen home\\n\\n${URL}\r\n`,
    )
  })
})
