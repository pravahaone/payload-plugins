import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/react/address/load-google-maps-script', () => ({
  loadGoogleMapsScript: () => Promise.resolve(),
}))

type Request = {
  address?: { sublocality?: string }
  uspsCASSEnabled?: boolean
}

/** Google's library, answering with `answer` and keeping each request. */
const stubGoogle = (answer: Record<string, unknown>) => {
  const requests: Request[] = []
  vi.stubGlobal('window', {
    google: {
      maps: {
        importLibrary: () =>
          Promise.resolve({
            AddressValidation: {
              fetchAddressValidation: (request: Request) => {
                requests.push(request)
                return Promise.resolve(answer)
              },
            },
          }),
      },
    },
  })
  return requests
}

const load = async (cass: boolean) => {
  const { validateAddress } =
    await import('../src/react/address/validate-address')
  return (input: Parameters<typeof validateAddress>[0]) =>
    validateAddress(input, { apiKey: 'key', uspsCass: cass })
}

const US = {
  locality: 'Springfield',
  country: 'US',
  postalCode: '62701',
  region: 'IL',
  streetAddress: '1 Main Street',
}
const complete = { verdict: { addressComplete: true } }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('USPS CASS on the Google check', () => {
  it('answers unavailable without a key, and asks Google nothing', async () => {
    const { validateAddress } =
      await import('../src/react/address/validate-address')
    const requests = stubGoogle(complete)
    expect(await validateAddress(US, {})).toEqual({ status: 'unavailable' })
    expect(requests).toEqual([])
  })

  it('is asked for a US address when the app turns it on', async () => {
    const validate = await load(true)
    const requests = stubGoogle(complete)
    await validate(US)
    await validate({ ...US, country: 'IN', region: '' })
    expect(requests.map((request) => request.uspsCASSEnabled)).toEqual([
      true,
      undefined,
    ])
  })

  it('is not asked for when it is off', async () => {
    const validate = await load(false)
    const requests = stubGoogle(complete)
    await validate(US)
    expect(requests[0]?.uspsCASSEnabled).toBeUndefined()
  })

  it('holds an address USPS cannot deliver to, even when Google passes it', async () => {
    const validate = await load(true)
    stubGoogle({ ...complete, uspsData: { dpvConfirmation: 'N' } })
    expect(await validate(US)).toMatchObject({
      status: 'needs-confirmation',
      unconfirmedComponentTypes: ['delivery_point'],
    })
  })

  it('asks for the apartment where USPS says one is missing', async () => {
    const validate = await load(true)
    stubGoogle({ ...complete, uspsData: { dpvConfirmation: 'D' } })
    expect(await validate(US)).toMatchObject({
      unconfirmedComponentTypes: ['subpremise'],
    })
  })

  it('leaves a deliverable address confirmed', async () => {
    const validate = await load(true)
    stubGoogle({ ...complete, uspsData: { dpvConfirmation: 'Y' } })
    expect(await validate(US)).toEqual({ status: 'confirmed' })
  })
})

describe('the state in Google’s suggestion', () => {
  const suggesting = (administrativeArea: string, regionCode: string) => ({
    address: {
      postalAddress: {
        addressLines: ['1 Main Street'],
        administrativeArea,
        locality: 'Springfield',
        postalCode: '62701',
        regionCode,
      },
    },
    verdict: { addressComplete: false },
  })

  it('is the code of the subdivision Google names, in any language the data has', async () => {
    const validate = await load(false)
    stubGoogle(suggesting('Tokyo', 'JP'))
    expect(
      await validate({ ...US, country: 'JP', postalCode: '', region: '13' }),
    ).toMatchObject({ suggested: { region: '13' } })
  })

  it('stays the person’s own where Google names none the country lists', async () => {
    const validate = await load(false)
    stubGoogle(suggesting('Atlantis', 'US'))
    expect(await validate(US)).toMatchObject({ suggested: { region: 'IL' } })
  })
})

describe('the dependent locality on the Google check', () => {
  it('is sent as Google’s sublocality, and taken back from the suggestion', async () => {
    const validate = await load(false)
    const requests = stubGoogle({
      address: {
        postalAddress: {
          addressLines: ['Calle 5 de Mayo 1'],
          administrativeArea: 'CDMX',
          locality: 'Ciudad de México',
          postalCode: '06000',
          regionCode: 'MX',
          sublocality: 'Centro Histórico',
        },
      },
      verdict: { addressComplete: false },
    })
    const result = await validate({
      locality: 'Ciudad de México',
      country: 'MX',
      dependentLocality: 'Centro',
      postalCode: '06000',
      region: 'CMX',
      streetAddress: 'Calle 5 de Mayo 1',
    })
    expect(requests[0]?.address?.sublocality).toBe('Centro')
    expect(result).toMatchObject({
      suggested: { dependentLocality: 'Centro Histórico' },
    })
  })
})
