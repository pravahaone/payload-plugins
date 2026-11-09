import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import { addDataAndFileToRequest, APIError } from 'payload'
import type { Config, Endpoint, PayloadRequest } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { storeOptions } from '../options'
import { admitInitiate } from './initiate'

const initiatePath = (name: string) => `/payments/${name}/initiate`
const confirmPath = (name: string) => `/payments/${name}/confirm-order`

/** An `APIError` as this guard answers it: its sentence, and the refusal it carries. */
const refusal = (error: unknown) => {
  if (error instanceof APIError) {
    const carried = error.data as null | { refusal?: unknown }

    // server-string: passes on the error's own sentence, with the key `refuse` gave it
    return Response.json(
      { message: error.message, refusal: carried?.refusal },
      { status: error.status },
    )
  }
  throw error
}

/** The captcha action a guest's payment answers, as the checkout names it. */
const CHECKOUT_CAPTCHA_ACTION = 'checkout'

/**
 * A guest opens a payment behind the page's challenge: a card tried and declined costs the site, and an order paid
 * at pickup writes rows and sends mail. The token rides in the header, or
 * in the body where the ecommerce plugin's client sends it; without the
 * site's check (`captcha.verify`) nothing is enforced. Checked here, once:
 * a token verifies once, and the adapter admits the same request again.
 */
const admitGuest = async (req: PayloadRequest, body: unknown) => {
  const given =
    req.headers.get('x-captcha-response') ??
    (body as null | { captchaToken?: unknown })?.captchaToken
  const captcha: { ok: boolean; reason?: string } = (await storeOptions(
    req.payload,
  ).captcha.verify?.(
    typeof given === 'string' ? given : null,
    CHECKOUT_CAPTCHA_ACTION,
  )) ?? { ok: true }
  if (!captcha.ok) {
    req.payload.logger.warn({
      msg: 'store: a guest checkout refused by captcha',
      reason: captcha.reason,
    })
    throw refuse(
      403,
      'store.refusals.captcha',
      'Verification failed. Please complete the challenge and try again.',
    )
  }
}

/**
 * A guard in front of the plugin's initiate endpoint. The plugin answers
 * every failure inside its handler with a generic 500 and a logged
 * stack, a refused checkout included; this reads the same body first,
 * from a clone so the plugin's own parse still runs, and answers a
 * refusal as the 400 it is, with the reason the customer reads, and a
 * guest's unanswered challenge as a 403. What passes goes to the plugin
 * untouched.
 */
const guardInitiateEndpoint = (config: Config, name: string): Config => {
  const endpoint = (config.endpoints ?? []).find(
    (candidate) =>
      candidate.path === initiatePath(name) && candidate.method === 'post',
  )
  if (!endpoint) return config
  const inner: Endpoint['handler'] = endpoint.handler
  endpoint.handler = async (req) => {
    const body = await (req as unknown as Request)
      .clone()
      .json()
      .catch(() => null)
    try {
      if (!req.user) await admitGuest(req, body)
      await admitInitiate({ body, req })
    } catch (error) {
      return refusal(error)
    }
    return inner(req)
  }
  return config
}

/**
 * The plugin's confirm-order endpoint, with the module's own handler in
 * its place. The plugin's handler owns the settlement its adapters must
 * hand back to it (the transaction claimed and marked succeeded, the
 * order created from the adapter's data, stock decremented), which is
 * not the store's order: the hold leaves the transaction pending, the
 * order is written from the transaction's own lines with the coupons
 * counted and the jobs queued, and Stripe's webhook writes the same
 * order without any endpoint. So the
 * route keeps its path, which the plugin's client posts to, and
 * the adapter's own `confirmOrder` answers it directly, a refusal as
 * its status with the reason.
 */
const replaceConfirmEndpoint = (
  config: Config,
  adapter: Pick<PaymentAdapter, 'confirmOrder' | 'name'>,
): Config => {
  const endpoint = (config.endpoints ?? []).find(
    (candidate) =>
      candidate.path === confirmPath(adapter.name) &&
      candidate.method === 'post',
  )
  if (!endpoint) return config
  endpoint.handler = async (req) => {
    await addDataAndFileToRequest(req)
    try {
      const result = await adapter.confirmOrder({
        data: req.data ?? {},
        req,
      } as never)
      // answer: the order's and the transaction's ids, and a sentence (`confirmStoreOrder`)
      return Response.json(result)
    } catch (error) {
      return refusal(error)
    }
  }
  return config
}

/**
 * Returns the config change that applies both of the plugin's changes to the
 * ecommerce plugin's payment endpoints, for every payment method.
 */
export const guardPaymentEndpoints =
  (adapters: readonly Pick<PaymentAdapter, 'confirmOrder' | 'name'>[]) =>
  (config: Config): Config =>
    adapters.reduce(
      (guarded, adapter) =>
        replaceConfirmEndpoint(
          guardInitiateEndpoint(guarded, adapter.name),
          adapter,
        ),
      config,
    )
