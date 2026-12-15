import { describe, expect, it } from 'vitest'

import type { Config, Field, FieldHook, TextField } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { profilePlugin, type ProfileOptions } from '../src'
import { normalizePhoneNumber } from '../src/account/phones'
import { getProfileOptions, resolveProfileOptions } from '../src/options'
import { testPermissions } from './options'

const getCountry = (code: string | undefined) =>
  resolveProfileOptions({ site: { defaultCountry: code } }).site.defaultCountry

describe('the default country', () => {
  it('takes an ISO code in any case, and reads one the phone library does not know as US', () => {
    expect(getCountry(' in ')).toBe('IN')
    expect(getCountry('GB')).toBe('GB')
    for (const code of [undefined, '', 'AQ', 'XX', 'usa']) {
      expect(getCountry(code), code).toBe('US')
    }
  })
})

describe('the countries texts go to', () => {
  it("are the site's own country unless named, and a name that is no country is refused", () => {
    expect(
      resolveProfileOptions({ site: { defaultCountry: 'gb' } }).sms.countries,
    ).toEqual(['GB'])
    expect(
      resolveProfileOptions({ sms: { countries: ['us', 'CA'] } }).sms.countries,
    ).toEqual(['US', 'CA'])
    expect(() => resolveProfileOptions({ sms: { countries: ['XX'] } })).toThrow(
      'sms.countries',
    )
  })
})

/** The config the plugin returns for an app in `country`, before Payload sanitizes it. */
const buildPluginConfig = async (
  country: string | undefined,
  site?: ProfileOptions['site'],
): Promise<Config> =>
  profilePlugin({
    access: testPermissions,
    auth: { baseUrl: 'http://localhost:3000' },
    site,
  })({
    admin: country ? { custom: { country } } : {},
    db: { defaultIDType: 'text' },
  } as unknown as Config)

/** The field at `path`, through arrays and rows. */
const requireField = (fields: readonly Field[], path: string[]): Field => {
  const [name, ...rest] = path
  for (const field of fields) {
    if (fieldAffectsData(field) && field.name === name) {
      return rest.length === 0 || !fieldHasSubFields(field)
        ? field
        : requireField(field.fields, rest)
    }
    if (!fieldAffectsData(field) && fieldHasSubFields(field)) {
      try {
        return requireField(field.fields, path)
      } catch {
        // Not in this row; the next field may hold it.
      }
    }
  }
  throw new Error(`no field ${path.join('.')}`)
}

const getUsersFields = (config: Config) =>
  config.collections!.find(({ slug }) => slug === 'users')!.fields

/** The country a new address row starts in. */
const getNewAddressCountry = (config: Config) =>
  (
    requireField(getUsersFields(config), ['addresses', 'country']) as {
      defaultValue: () => unknown
    }
  ).defaultValue()

/** A national number as the phone field stores it. */
const getStoredNumber = (config: Config, value: string) => {
  const hook = (
    requireField(getUsersFields(config), ['phones', 'number']) as TextField
  ).hooks!.beforeChange![0] as FieldHook
  return hook({ value } as Parameters<FieldHook>[0])
}

describe("the app's country", () => {
  it('is the one a new address row and a phone number are read in when the plugin is given none', async () => {
    const config = await buildPluginConfig('GB')
    expect.soft(getNewAddressCountry(config)).toBe('GB')
    expect.soft(getStoredNumber(config, '020 7946 0000')).toBe('+442079460000')
    expect
      .soft(normalizePhoneNumber('020 7946 0000', config))
      .toBe('+442079460000')
    expect.soft(getProfileOptions(config).sms.countries).toEqual(['GB'])
  })

  it("gives way to the plugin's own option, and is US where neither is set", async () => {
    const given = await buildPluginConfig('GB', { defaultCountry: 'CA' })
    expect(getNewAddressCountry(given)).toBe('CA')
    expect(getProfileOptions(given).sms.countries).toEqual(['CA'])
    const neither = await buildPluginConfig(undefined)
    expect(getNewAddressCountry(neither)).toBe('US')
    expect(getStoredNumber(neither, '(312) 555-0134')).toBe('+13125550134')
  })
})
