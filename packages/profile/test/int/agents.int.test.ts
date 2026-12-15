import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  executeAuthStrategies,
  getPayload,
  type Payload,
} from 'payload'

import config from '../../dev/payload.config'
import { agentSessionTokens } from '../../src/agents'
import { getAuth } from '../../src/auth'

/**
 * A person's AI agent, signed in by a Better Auth session of theirs, as
 * Payload's MCP plugin calls the two hooks: on Allow, and on every call.
 */

let payload: Payload
let user: { id: number | string }

beforeAll(async () => {
  payload = await getPayload({ config })
  user = await payload.create({
    collection: 'users',
    data: {
      email: `agent-${Date.now()}@example.com`,
      emailVerified: true,
      name: 'Agent person',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.delete({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
  })
  await payload.db.destroy?.()
})

describe('agentSessionTokens', () => {
  it('signs an agent in as its person, by a session they see and end', async () => {
    const allowing = await createPayloadRequest({
      payload,
      user: { ...user, collection: 'users' } as never,
    })
    const { accessToken } = await agentSessionTokens.issueToken({
      client: { name: 'Test agent', redirectURI: 'http://localhost:9/cb' },
      req: allowing,
    })
    expect(accessToken.startsWith('v1:')).toBe(true)

    const calling = await createPayloadRequest({ payload })
    const authenticate = (token: string) =>
      agentSessionTokens.authenticate({ req: calling, token })
    expect((await authenticate(accessToken))?.id).toBe(user.id)
    expect((await authenticate(accessToken))?.collection).toBe('users')

    const context = await getAuth(payload).$context
    const [session] = (
      await context.internalAdapter.listSessions(String(user.id))
    ).filter((each) => each.userAgent === 'Test agent/MCP (agent)')
    expect(session).toBeDefined()

    // Rolled as a browser's is, once it is a day old.
    const old = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
    await context.internalAdapter.updateSession(session!.token, {
      expiresAt: old,
    })
    await authenticate(accessToken)
    const rolled = await context.internalAdapter.findSession(session!.token)
    expect(rolled!.session.expiresAt.valueOf()).toBeGreaterThan(old.valueOf())

    // Neither the sealed token nor the session's own is a sign-in anywhere else.
    for (const value of [accessToken, session!.token]) {
      for (const headers of [
        new Headers({ authorization: `Bearer ${value}` }),
        new Headers({ cookie: `better-auth.session_token=${value}` }),
      ]) {
        expect(
          (await executeAuthStrategies({ headers, payload } as never)).user,
        ).toBeNull()
      }
    }
    expect(await authenticate(session!.token)).toBeNull()
    expect(
      await authenticate(
        payload.encrypt(
          JSON.stringify({ token: session!.token, type: 'client' }),
        ),
      ),
    ).toBeNull()

    await context.internalAdapter.deleteSession(session!.token)
    expect(await authenticate(accessToken)).toBeNull()
  })
})
