// server-strings: staff — the payments inbox is worked from the admin panel, by those who may work it
import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { getPaymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import { canReconcilePayments } from './access'
import { importBankCsv } from './bank-csv-source'
import {
  allocateIncomingPayment,
  setIncomingPaymentAside,
  suggestAllocations,
} from './inbox'
import type { AllocationPart, IncomingPaymentRow } from './registry'

// The inbox is staff's and the admin panel's language, so its refusals are
// English sentences and not message keys.
const gate = (req: PayloadRequest) => {
  if (!req.user) throw new APIError('Sign in to work the payments inbox.', 401)
  if (!canReconcilePayments({ req })) {
    throw new APIError('You may not work the payments inbox.', 403)
  }
}

const getRouteId = (req: PayloadRequest): string => {
  const id = req.routeParams?.id as string | undefined
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw new APIError('Which payment?', 400)
  }
  return String(id)
}

/**
 * The `POST /api/incoming-payments/import` endpoint, which takes
 * `{ profile, csv }` and reads a bank's export with one of the app's bank
 * profiles.
 */
const importEndpoint: Endpoint = {
  method: 'post',
  path: '/import',
  handler: async (req) => {
    gate(req)
    const body = await readJsonBody(req)
    const profiles = getPaymentOptions(req.payload).bank.profiles
    const profile =
      typeof body.profile === 'string' ? profiles.get(body.profile) : undefined
    if (!profile) {
      throw new APIError(
        profiles.size === 0
          ? 'This app reads no bank’s export.'
          : `Name one of the bank profiles: ${[...profiles.keys()].join(', ')}.`,
        400,
      )
    }
    if (typeof body.csv !== 'string' || !body.csv.trim()) {
      throw new APIError('Send the export’s text as `csv`.', 400)
    }
    // answer: what the import made, by count and id
    return Response.json(
      await importBankCsv({
        csv: body.csv,
        payload: req.payload,
        profile,
        req,
      }),
    )
  },
}

/**
 * The `GET /api/incoming-payments/:id/suggestions[?member=]` endpoint, which
 * answers with what the payment could be, for the member a person chose or
 * else the payer as the inbox read them, from the targets the caller may
 * allocate to.
 */
const suggestionsEndpoint: Endpoint = {
  method: 'get',
  path: '/:id/suggestions',
  handler: async (req) => {
    gate(req)
    const payment = await req.payload.findByID({
      collection: INCOMING_PAYMENTS_SLUG,
      id: getRouteId(req),
      depth: 0,
      overrideAccess: true,
      req,
    })
    const chosen = req.query?.member
    let member: string | undefined
    if (typeof chosen === 'string' && chosen) {
      const found = await req.payload
        .findByID({
          collection: getPaymentOptions(req.payload).slugMap.users,
          depth: 0,
          id: chosen,
          overrideAccess: true,
          req,
          select: {},
        })
        .catch(() => null)
      if (!found) throw new APIError('No such member.', 404)
      member = String(found.id)
    }
    // answer: the payer's member by id, and each candidate by label, id and amount
    return Response.json(
      await suggestAllocations({
        forUser: req.user,
        member,
        payload: req.payload,
        payment: payment as unknown as IncomingPaymentRow,
        req,
      }),
    )
  },
}

const parseAllocationPart = (
  value: unknown,
): AllocationPart & { target: string } => {
  const part = (value ?? {}) as Record<string, unknown>
  const kind = part.kind
  if (kind !== 'attach' && kind !== 'create' && kind !== 'settle') {
    throw new APIError('A part is one of attach, create or settle.', 400)
  }
  if (typeof part.target !== 'string' || typeof part.amount !== 'number') {
    throw new APIError('A part names its target and its amount.', 400)
  }
  return {
    amount: part.amount,
    doc:
      typeof part.doc === 'string' || typeof part.doc === 'number'
        ? String(part.doc)
        : undefined,
    entry: typeof part.entry === 'string' ? part.entry : undefined,
    kind,
    member:
      typeof part.member === 'string' || typeof part.member === 'number'
        ? part.member
        : undefined,
    report:
      typeof part.report === 'string' || typeof part.report === 'number'
        ? String(part.report)
        : undefined,
    target: part.target,
  }
}

/**
 * The `POST /api/incoming-payments/:id/allocate` endpoint, which takes
 * `{ parts, member?, remember? }`: a person confirms what the payment was.
 */
const allocateEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/allocate',
  handler: async (req) => {
    gate(req)
    const body = await readJsonBody(req)
    const member =
      typeof body.member === 'string' || typeof body.member === 'number'
        ? body.member
        : null
    const allocated = await allocateIncomingPayment({
      id: getRouteId(req),
      member,
      parts: Array.isArray(body.parts)
        ? body.parts.map(parseAllocationPart)
        : [],
      payload: req.payload,
      remember: body.remember === true,
      req,
    })
    return Response.json(
      await req.payload.findByID({
        collection: INCOMING_PAYMENTS_SLUG,
        depth: 0,
        disableErrors: true,
        id: allocated.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}

/**
 * The `POST /api/incoming-payments/:id/set-aside` endpoint, which takes
 * `{ reason }` and sets the payment aside.
 */
const setAsideEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/set-aside',
  handler: async (req) => {
    gate(req)
    const body = await readJsonBody(req)
    const payment = await setIncomingPaymentAside({
      id: getRouteId(req),
      payload: req.payload,
      reason: typeof body.reason === 'string' ? body.reason : '',
      req,
    })
    return Response.json(
      await req.payload.findByID({
        collection: INCOMING_PAYMENTS_SLUG,
        depth: 0,
        disableErrors: true,
        id: payment.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}

/**
 * The `POST /api/incoming-payments/:id/reopen` endpoint, which takes up
 * again a payment that was set aside.
 */
const reopenEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/reopen',
  handler: async (req) => {
    gate(req)
    const payment = await setIncomingPaymentAside({
      id: getRouteId(req),
      payload: req.payload,
      reason: null,
      req,
    })
    return Response.json(
      await req.payload.findByID({
        collection: INCOMING_PAYMENTS_SLUG,
        depth: 0,
        disableErrors: true,
        id: payment.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}

/** The inbox's own routes, mounted on its collection. */
export const inboxEndpoints: Endpoint[] = [
  importEndpoint,
  suggestionsEndpoint,
  allocateEndpoint,
  setAsideEndpoint,
  reopenEndpoint,
]
