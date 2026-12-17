import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getOptionalSteps } from '../../src/account/get-optional-steps'
import { updateEmailRows } from '../../src/account/user-emails'
import type { OptionalSteps } from '../../src/lib'
import type { User } from '../../src/types'
import { getAnswer } from '../answer'

/**
 * A member's optional steps are read on the server, once, for every surface:
 * the endpoint a page and an app read answers what the function a mail calls
 * answers, in one order, with the same first open step.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const createMember = async (name: string): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `steps-${name}-${stamp}@example.test`,
      emailVerified: true,
      name: 'Steps',
    } as never,
    overrideAccess: true,
  })) as unknown as User

const ask = async (member: null | User, locale?: string): Promise<Response> => {
  const endpoint = (payload.collections.users!.config.endpoints || []).find(
    (candidate) =>
      candidate.path === '/optional-steps' && candidate.method === 'get',
  )
  if (!endpoint) throw new Error('no GET /optional-steps endpoint')
  const req = await createPayloadRequest({ payload })
  Object.assign(req, {
    query: locale ? { locale } : {},
    user: member ? { ...member, collection: 'users' } : null,
  })
  return getAnswer(endpoint.handler(req))
}

describe('the optional steps, read on the server', () => {
  it('answers the steps in order, each with where to act, and the first open one', async () => {
    const member = await createMember('order')
    const response = await ask(member, 'es')
    expect(response.status).toBe(200)
    const answer = (await response.json()) as OptionalSteps

    expect(
      answer.steps.map((step) => [step.id, step.complete, step.href]),
    ).toEqual([
      ['another-address', false, '/es/account#account-emails-add'],
      ['passkey', false, '/es/account/security#account-passkeys'],
      ['name', false, '/es/account#account-name'],
    ])
    expect(answer.firstOpen).toEqual(answer.steps[0])
    expect(answer.firstOpen?.actionLabel).toBe(
      'profile.nudges.items.anotherAddress.action',
    )
  })

  it('answers the function a mail calls, and moves on when the step is done', async () => {
    const member = await createMember('moves')
    const read = async () =>
      [
        (await (await ask(member, 'en')).json()) as OptionalSteps,
        await getOptionalSteps(payload, { locale: 'en', userId: member.id }),
      ] as const

    const [asked, called] = await read()
    expect(asked.firstOpen?.id).toBe('another-address')
    expect(called?.firstOpen).toEqual(asked.firstOpen)
    expect(called?.steps).toEqual(asked.steps)

    await updateEmailRows({
      mutate: (rows) => [
        ...rows,
        {
          address: `steps-second-${stamp}@example.test`,
          isPrimary: false,
        } as (typeof rows)[number],
      ],
      payload,
      userId: member.id,
    })

    const [askedNext, calledNext] = await read()
    expect(askedNext.firstOpen?.id).toBe('passkey')
    expect(calledNext?.firstOpen).toEqual(askedNext.firstOpen)
    expect(askedNext.steps[0]).toMatchObject({
      complete: true,
      id: 'another-address',
    })
  })

  it('offers two-factor to a member with a password alone', async () => {
    const member = await createMember('password')
    await payload.create({
      collection: 'accounts',
      data: {
        accountId: String(member.id),
        password: 'not-a-real-hash',
        providerId: 'credential',
        user: member.id,
      } as never,
      overrideAccess: true,
    })
    const answer = await getOptionalSteps(payload, {
      locale: 'en',
      userId: member.id,
    })
    expect(answer?.steps.map((step) => step.id)).toEqual([
      'another-address',
      'passkey',
      'two-factor',
      'name',
    ])
  })

  it('counts an authenticator app as the stronger second step', async () => {
    const member = await createMember('app')
    await payload.create({
      collection: 'accounts',
      data: {
        accountId: String(member.id),
        password: 'not-a-real-hash',
        providerId: 'credential',
        user: member.id,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'twoFactors',
      data: {
        backupCodes: 'none',
        secret: 'none',
        user: member.id,
        verified: true,
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      data: { twoFactorEnabled: true } as never,
      id: member.id,
      overrideAccess: true,
    })
    const answer = await getOptionalSteps(payload, {
      locale: 'en',
      userId: member.id,
    })
    expect(answer?.steps.map((step) => [step.id, step.complete])).toEqual([
      ['another-address', false],
      ['passkey', false],
      ['two-factor', true],
      ['stronger-second-step', true],
      ['name', false],
    ])
  })

  it('reads the default language where none, or an unknown one, is asked', async () => {
    const member = await createMember('locale')
    for (const locale of [undefined, 'xx']) {
      const answer = (await (await ask(member, locale)).json()) as OptionalSteps
      expect(answer.steps[0]?.href).toBe('/en/account#account-emails-add')
    }
  })

  it('refuses a visitor who is not signed in', async () => {
    const response = await ask(null)
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({
      errors: [
        { data: { refusal: { key: 'profile.refusals.signInRequired' } } },
      ],
    })
  })
})
