import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ValidationError, type Config, type Endpoint } from 'payload'

import { overridePaymentEndpoints } from '../src/payments/endpoints'
import { validateCheckoutRequest } from '../src/payments/initiate'

/** The action the checkout's widget names. */
const ACTION = 'checkout'
const MEMBER = { id: 'member-1' }

/** The site's captcha check, as the store takes it (`captcha.verify`). */
const verifyCaptcha = vi.hoisted(() => vi.fn())
vi.mock('../src/options', async (original) => ({
  ...(await original<object>()),
  getStoreOptions: () => ({ captcha: { verify: verifyCaptcha } }),
}))
vi.mock('../src/payments/initiate', () => ({
  validateCheckoutRequest: vi.fn(async () => ({})),
}))

/** The plugin's initiate route behind the module's guard, its own handler answering `opened`. */
const guarded = (): Endpoint['handler'] => {
  // A site's config as far as the guard reads it: the plugin's route alone.
  const appConfig: Partial<Config> = {
    endpoints: [
      {
        handler: async () => Response.json({ opened: true }),
        method: 'post',
        path: '/payments/stripe/initiate',
      },
    ],
  }
  const config = overridePaymentEndpoints([
    { confirmOrder: vi.fn() as never, name: 'stripe' },
  ])(appConfig as Config)
  return config.endpoints![0]!.handler
}

/** A request to open a payment, as a guest unless `user` says otherwise; a string body is sent as written. */
const requestWith = (
  body: object | string,
  {
    headers = {},
    user = null,
  }: { headers?: Record<string, string>; user?: null | object } = {},
) =>
  Object.assign(
    new Request('http://localhost/api/payments/stripe/initiate', {
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers,
      method: 'POST',
    }),
    { payload: { logger: { warn: vi.fn() } }, user },
  ) as never

beforeEach(() => verifyCaptcha.mockReset())

describe('opening a payment', () => {
  it('asks a guest for the page’s challenge, the token in the body', async () => {
    verifyCaptcha.mockResolvedValue({ ok: true, skipped: false })
    const response = await guarded()(requestWith({ captchaToken: 'token' }))
    expect(verifyCaptcha).toHaveBeenCalledWith('token', ACTION)
    expect(await response.json()).toEqual({ opened: true })
  })

  it('refuses a guest whose challenge fails, before the plugin opens anything', async () => {
    verifyCaptcha.mockResolvedValue({ ok: false, reason: 'missing-token' })
    const response = await guarded()(requestWith({}))
    expect(response.status).toBe(403)
    expect(JSON.stringify(await response.json())).toContain(
      'store.refusals.captcha',
    )
  })

  it('takes the token from the header before the body', async () => {
    verifyCaptcha.mockResolvedValue({ ok: true, skipped: false })
    await guarded()(
      requestWith(
        { captchaToken: 'from-body' },
        { headers: { 'x-captcha-response': 'from-header' } },
      ),
    )
    expect(verifyCaptcha).toHaveBeenCalledWith('from-header', ACTION)
  })

  it.each([
    ['a null token', { captchaToken: null }],
    ['a token that is not a string', { captchaToken: 42 }],
    ['a body that is not JSON', 'not json'],
  ])('asks for the challenge with no token given %s', async (_case, body) => {
    verifyCaptcha.mockResolvedValue({ ok: false, reason: 'missing-token' })
    const response = await guarded()(requestWith(body))
    expect(verifyCaptcha).toHaveBeenCalledWith(null, ACTION)
    expect(response.status).toBe(403)
  })

  it('asks a signed-in customer for none', async () => {
    const response = await guarded()(requestWith({}, { user: MEMBER }))
    expect(verifyCaptcha).not.toHaveBeenCalled()
    expect(await response.json()).toEqual({ opened: true })
  })

  it('answers an address refused by part as Payload answers a save, each part with its message', async () => {
    const errors = [
      { message: 'Invalid postal code', path: 'shippingAddress.postalCode' },
    ]
    vi.mocked(validateCheckoutRequest).mockRejectedValueOnce(
      new ValidationError({ errors }),
    )
    const response = await guarded()(requestWith({}, { user: MEMBER }))
    expect(response.status).toBe(400)
    expect((await response.json()).errors[0].data.errors).toEqual(errors)
  })
})
