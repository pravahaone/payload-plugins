import { describe, expect, it } from 'vitest'

import type { Payload } from 'payload'

import { stripeAdapter, getStripeSiteMark } from '../src/stripe'

/** A payload whose payment options hold `adapter` as the site's Stripe. */
const payloadWith = (adapter?: ReturnType<typeof stripeAdapter>) =>
  ({
    config: {
      custom: {
        'pravaha.payment': { processors: adapter ? [adapter] : [] },
      },
    },
  }) as unknown as Payload

const MARKED = payloadWith(
  stripeAdapter({
    secretKey: 'sk_test_x',
    siteMark: { key: 'site', value: 'events' },
  }),
)

describe('the mark a site puts on what it makes at Stripe', () => {
  it('is carried by the adapter the site builds', () => {
    expect(
      stripeAdapter({
        secretKey: 'sk_test_x',
        siteMark: { key: 'site', value: 'events' },
      }),
    ).toMatchObject({ siteMark: { key: 'site', value: 'events' } })
  })

  it.each([
    ['an empty key', { key: '', value: 'events' }, 'siteMark.key'],
    [
      'a key over 40 characters',
      { key: 'k'.repeat(41), value: 'x' },
      'siteMark.key',
    ],
    ['a key with a bracket', { key: 'site[a]', value: 'x' }, 'siteMark.key'],
    ['a key with a quote', { key: "site'", value: 'x' }, 'siteMark.key'],
    ['an empty value', { key: 'site', value: '' }, 'siteMark.value'],
    [
      'a value over 500 characters',
      { key: 'site', value: 'v'.repeat(501) },
      'siteMark.value',
    ],
    ['a value with a quote', { key: 'site', value: "a'b" }, 'siteMark.value'],
    [
      'a value with a backslash',
      { key: 'site', value: 'a\\b' },
      'siteMark.value',
    ],
  ])('refuses %s when the adapter is built', (_case, siteMark, named) => {
    expect(() => stripeAdapter({ secretKey: 'sk_test_x', siteMark })).toThrow(
      named,
    )
  })

  it('takes a pair at the limits Stripe sets', () => {
    expect(() =>
      stripeAdapter({
        secretKey: 'sk_test_x',
        siteMark: { key: 'k'.repeat(40), value: 'v'.repeat(500) },
      }),
    ).not.toThrow()
  })

  it('is the pair a Stripe object is made with, and nothing without one', () => {
    expect(getStripeSiteMark(MARKED).metadata).toEqual({ site: 'events' })
    expect(
      getStripeSiteMark(payloadWith(stripeAdapter({ secretKey: 'sk_test_x' })))
        .metadata,
    ).toEqual({})
    expect(getStripeSiteMark(payloadWith()).metadata).toEqual({})
  })

  it('tells an object another site made by the site’s key with another value', () => {
    const { madeElsewhere } = getStripeSiteMark(MARKED)
    expect(madeElsewhere({ paymentType: 'donation', site: 'main' })).toBe(true)
    expect(madeElsewhere({ site: '' })).toBe(true)
    // The site's own, and one made before the site had a mark.
    expect(madeElsewhere({ paymentType: 'donation', site: 'events' })).toBe(
      false,
    )
    expect(madeElsewhere({ paymentType: 'donation' })).toBe(false)
    expect(madeElsewhere(null)).toBe(false)
    expect(madeElsewhere(undefined)).toBe(false)
  })

  it('takes every object as the site’s own where the site has no mark', () => {
    const { madeElsewhere } = getStripeSiteMark(
      payloadWith(stripeAdapter({ secretKey: 'sk_test_x' })),
    )
    expect(madeElsewhere({ site: 'main' })).toBe(false)
  })
})
