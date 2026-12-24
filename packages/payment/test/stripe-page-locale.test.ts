import { describe, expect, it } from 'vitest'

import type { Payload } from 'payload'

import { getStripeCheckoutLocale, getStripePortalLocale } from '../src/stripe'

/** A payload of an app whose default locale is `defaultLocale`. */
const payloadIn = (defaultLocale: string) =>
  ({
    config: {
      localization: { defaultLocale, localeCodes: [defaultLocale, 'es'] },
    },
  }) as unknown as Payload

describe("the language of Stripe's pages", () => {
  it.each([
    ['es', 'en', 'es', 'es'],
    ['ar', 'en', 'ar', 'en'],
    ['en-AU', 'en', 'en', 'en-AU'],
    ['bn', 'fr', 'fr', 'fr'],
    ['bn', 'te', undefined, undefined],
    // The script says which Chinese: Stripe names it by a region.
    ['zh-Hant', 'en', 'zh-TW', 'zh-TW'],
    ['zh-Hant-TW', 'en', 'zh-TW', 'zh-TW'],
    ['zh-Hans', 'en', 'zh', 'zh'],
  ])(
    'for a page in %s of an app in %s is %s in Checkout and %s in the portal',
    (locale, defaultLocale, checkout, portal) => {
      const payload = payloadIn(defaultLocale)
      expect(getStripeCheckoutLocale(payload, locale)).toBe(checkout)
      expect(getStripePortalLocale(payload, locale)).toBe(portal)
    },
  )
})
