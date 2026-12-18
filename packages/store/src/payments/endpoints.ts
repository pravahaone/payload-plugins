import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import {
  addDataAndFileToRequest,
  APIError,
  formatErrors,
  ValidationError,
} from 'payload'
import type { Config, Endpoint, PayloadRequest } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { getStoreOptions } from '../options'
import { validateCheckoutRequest } from './initiate'

const buildInitiatePath = (name: string) => `/payments/${name}/initiate`
const buildConfirmOrderPath = (name: string) =>
  `/payments/${name}/confirm-order`

/**
 * Returns the response for an `APIError` as this guard answers it: its
 * sentence and the refusal it carries; for a `ValidationError`, Payload's
 * own error body, each part with its message. Any other error is thrown.
 */
const refusal = (error: unknown) => {
  if (error instanceof ValidationError) {
    // answer: Payload's own error body, `errors[0].data.errors` by path
    return Response.json(formatErrors(error), { status: error.status })
  }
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

/** The `req.context` key that holds a payment method's refusal. */
const REFUSED = 'storePaymentRefusal'

/**
 * Returns the payment method with its `initiatePayment` keeping a refusal it
 * throws on the request's context, for {@link wrapInitiateEndpoint} to answer:
 * the ecommerce plugin answers anything its method throws with a generic 500.
 */
export const keepPaymentRefusal = <
  T extends Pick<PaymentAdapter, 'initiatePayment'>,
>(
  method: T,
): T => ({
  ...method,
  initiatePayment: async (args) => {
    try {
      return await method.initiatePayment(args)
    } catch (error) {
      if (error instanceof APIError || error instanceof ValidationError) {
        args.req.context[REFUSED] = error
      }
      throw error
    }
  },
})

/** The captcha action a guest's payment answers, as the checkout names it. */
const CHECKOUT_CAPTCHA_ACTION = 'checkout'

/**
 * Checks a guest's captcha before their payment opens: a card tried and
 * declined costs the app, and an order paid at pickup writes documents and
 * sends email. The token comes in the `x-captcha-response` header, or in the
 * body where the ecommerce plugin's client sends it; without the app's
 * `captcha.verify`, nothing is checked. Checked here, once: a token verifies
 * once, and the adapter admits the same request again.
 */
const admitGuest = async (req: PayloadRequest, body: unknown) => {
  const given =
    req.headers.get('x-captcha-response') ??
    (body as null | { captchaToken?: unknown })?.captchaToken
  const captcha: { ok: boolean; reason?: string } = (await getStoreOptions(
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
    throw createRefusalError(
      403,
      'store.refusals.captcha',
      'Verification failed. Please complete the challenge and try again.',
    )
  }
}

/**
 * Puts a guard in front of the ecommerce plugin's initiate endpoint, which
 * answers every failure inside its handler with a generic 500 and a logged
 * stack, a refused checkout included. The guard reads the same body first,
 * from a clone so the ecommerce plugin's own parse still runs, and answers a
 * refusal as the 400 it is, with the reason the customer reads, and a
 * guest's failed captcha as a 403. What passes goes on; a refusal the payment
 * method then throws (`keepPaymentRefusal`), such as an item sold out since,
 * is answered as its own status and reason in place of the 500.
 */
const wrapInitiateEndpoint = (config: Config, name: string): Config => {
  const endpoint = (config.endpoints ?? []).find(
    (candidate) =>
      candidate.path === buildInitiatePath(name) && candidate.method === 'post',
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
      await validateCheckoutRequest({ body, req })
    } catch (error) {
      return refusal(error)
    }
    const response = await inner(req)
    if (response.status !== 500) return response
    const refused = req.context[REFUSED]
    return refused ? refusal(refused) : response
  }
  return config
}

/**
 * Replaces the handler of the ecommerce plugin's confirm-order endpoint with
 * the adapter's own `confirmOrder`. The ecommerce plugin's handler settles
 * the payment itself (the transaction marked succeeded, the order created
 * from the adapter's data, stock decremented), which is not how this plugin
 * records an order: the hold leaves the transaction pending, the order is
 * written from the transaction's own lines with the coupons counted and the
 * jobs queued, and Stripe's webhook writes the same order without any
 * endpoint. The route keeps its path, which the ecommerce plugin's client
 * posts to, and answers a refusal as its status with the reason.
 */
const replaceConfirmEndpoint = (
  config: Config,
  adapter: Pick<PaymentAdapter, 'confirmOrder' | 'name'>,
): Config => {
  const endpoint = (config.endpoints ?? []).find(
    (candidate) =>
      candidate.path === buildConfirmOrderPath(adapter.name) &&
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
export const overridePaymentEndpoints =
  (adapters: readonly Pick<PaymentAdapter, 'confirmOrder' | 'name'>[]) =>
  (config: Config): Config =>
    adapters.reduce(
      (guarded, adapter) =>
        replaceConfirmEndpoint(
          wrapInitiateEndpoint(guarded, adapter.name),
          adapter,
        ),
      config,
    )
