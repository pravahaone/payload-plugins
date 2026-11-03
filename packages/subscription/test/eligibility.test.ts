import { describe, expect, it } from 'vitest'

import { isSubscribedToAnyTag, isSubscribedToTag } from '../src/lib/eligibility'

// `isSubscribedToTag` is what stands between the send job and mailing
// people who opted out. The query that feeds it cannot be trusted: Payload
// joins the array table twice, so it matches a user with some row for tag
// X and some subscribed row, not necessarily the same row. The case cannot
// occur with a single tag, which is why it is pinned here.

const TAG_A = 1
const TAG_B = 2

describe('isSubscribedToTag', () => {
  it('refuses the cross-tag shape the SQL query wrongly matches', () => {
    // Subscribed to A, unsubscribed from B. The SQL query for "subscribed to B"
    // MATCHES this person (they have a B row, and they have a subscribed row).
    // Getting this wrong mails someone who explicitly opted out.
    const subscriptions = [
      { status: 'subscribed', tag: TAG_A },
      { status: 'unsubscribed', tag: TAG_B },
    ]

    expect(isSubscribedToTag(subscriptions, TAG_B)).toBe(false)
    expect(isSubscribedToTag(subscriptions, TAG_A)).toBe(true)
  })

  it('refuses a pending row - double opt-in is not optional', () => {
    // `pending` means the confirmation link was never opened, so we have no
    // proof of mailbox control. Mailing them is single opt-in by accident.
    expect(isSubscribedToTag([{ status: 'pending', tag: TAG_A }], TAG_A)).toBe(
      false,
    )
  })

  it('refuses an unsubscribed row for the same tag', () => {
    expect(
      isSubscribedToTag([{ status: 'unsubscribed', tag: TAG_A }], TAG_A),
    ).toBe(false)
  })

  it('accepts when one of several rows matches on both fields', () => {
    expect(
      isSubscribedToTag(
        [
          { status: 'unsubscribed', tag: TAG_A },
          { status: 'pending', tag: 3 },
          { status: 'subscribed', tag: TAG_B },
        ],
        TAG_B,
      ),
    ).toBe(true)
  })

  it('compares ids across the three shapes Payload returns', () => {
    // A tag arrives as a number from Postgres, a string from a URL, and a
    // populated object at depth > 0. A strict === on any pair of those silently
    // returns false and the mailing goes to nobody - which reads as a delivery
    // problem, not a comparison bug.
    expect(isSubscribedToTag([{ status: 'subscribed', tag: 7 }], '7')).toBe(
      true,
    )
    expect(isSubscribedToTag([{ status: 'subscribed', tag: '7' }], 7)).toBe(
      true,
    )
    expect(
      isSubscribedToTag([{ status: 'subscribed', tag: { id: 7 } }], 7),
    ).toBe(true)
  })

  it('handles absent, empty and malformed rows without throwing', () => {
    // The send job calls this per recipient across a whole list; one bad row
    // must not abort a mailing mid-flight.
    expect(isSubscribedToTag(undefined, TAG_A)).toBe(false)
    expect(isSubscribedToTag(null, TAG_A)).toBe(false)
    expect(isSubscribedToTag([], TAG_A)).toBe(false)
    expect(isSubscribedToTag([{}], TAG_A)).toBe(false)
    expect(isSubscribedToTag([{ tag: null, status: null }], TAG_A)).toBe(false)
  })

  it('leaves out a subscription confirmed after the issue was made', () => {
    const made = '2026-10-14T12:00:00.000Z'
    const at = (confirmedAt?: string) => [
      { confirmedAt, status: 'subscribed', tag: TAG_A },
    ]
    expect(isSubscribedToTag(at('2026-10-14T11:59:59.000Z'), TAG_A, made)).toBe(
      true,
    )
    expect(isSubscribedToTag(at('2026-10-14T12:00:01.000Z'), TAG_A, made)).toBe(
      false,
    )
    // Set by hand or imported: no moment to hold it to.
    expect(isSubscribedToTag(at(), TAG_A, made)).toBe(true)
    expect(isSubscribedToTag(at('2026-10-14T12:00:01.000Z'), TAG_A)).toBe(true)
  })

  it('does not match a different tag id that shares a prefix', () => {
    // Guards the string comparison: '1' must not match '12'.
    expect(isSubscribedToTag([{ status: 'subscribed', tag: 12 }], 1)).toBe(
      false,
    )
  })
})

describe('isSubscribedToAnyTag', () => {
  it('is true when any of the tags has a confirmed row, on its own row', () => {
    const rows = [
      { status: 'unsubscribed', tag: TAG_A },
      { status: 'subscribed', tag: TAG_B },
    ]
    expect(isSubscribedToAnyTag(rows, [TAG_A, TAG_B])).toBe(true)
    expect(isSubscribedToAnyTag(rows, [TAG_A])).toBe(false)
    expect(isSubscribedToAnyTag(rows, [])).toBe(false)
  })
})
