import type { PayloadRequest } from 'payload'

import { getAuth } from '../auth/instance'
import { USERS_SLUG } from '../users/base'

/** What a sealed token holds, so no other sealed value passes for one. */
const TOKEN_TYPE = '@pravahaone/payload-profile/agent-session'

/**
 * Encrypts a Better Auth session token as the MCP plugin encrypts its own
 * values: no auth strategy reads it, so it works at `/api/mcp` alone.
 */
const seal = (req: PayloadRequest, token: string): string =>
  req.payload.encrypt(JSON.stringify({ token, type: TOKEN_TYPE }))

const unseal = (req: PayloadRequest, value: string): string | undefined => {
  // Only the v1 format is authenticated; older ones decrypt anything.
  if (!value.startsWith('v1:')) return undefined
  try {
    const data = JSON.parse(req.payload.decrypt(value)) as {
      token?: unknown
      type?: unknown
    }
    return data.type === TOKEN_TYPE && typeof data.token === 'string'
      ? data.token
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Creates, when a person clicks Allow, a Better Auth session for them, which
 * they end from their active sessions like any other. Its user agent is written
 * as a browser's (`<client name>/MCP (agent)`), so that list, which shows the
 * browser a user agent names, shows the client's name. It lasts and rolls as a
 * browser's session does, so no expiry or refresh token is given: the client
 * signs in again on a 401.
 */
const issueToken = async ({
  client,
  req,
}: {
  client: { name: string; redirectURI: string }
  req: PayloadRequest
}): Promise<{ accessToken: string }> => {
  const context = await getAuth(req.payload).$context
  const session = await context.internalAdapter.createSession(
    String(req.user!.id),
    false,
    { userAgent: `${client.name}/MCP (agent)` },
  )
  return { accessToken: seal(req, session.token) }
}

/**
 * Returns, on every MCP call, the user whose session the token holds, while
 * the session lasts, extending its expiry as Better Auth extends a
 * browser's. Revoking the session makes the next call answer 401.
 */
const authenticate = async ({
  req,
  token,
}: {
  req: PayloadRequest
  token: string
}): Promise<PayloadRequest['user']> => {
  const sessionToken = unseal(req, token)
  if (!sessionToken) return null
  const context = await getAuth(req.payload).$context
  const found = await context.internalAdapter.findSession(sessionToken)
  if (!found || found.session.expiresAt.valueOf() <= Date.now()) return null
  const { expiresIn, updateAge } = context.sessionConfig
  if (
    found.session.expiresAt.valueOf() - (expiresIn - updateAge) * 1000 <=
    Date.now()
  ) {
    await context.internalAdapter.updateSession(sessionToken, {
      expiresAt: new Date(Date.now() + expiresIn * 1000),
      updatedAt: new Date(),
    })
  }
  const user = await req.payload.findByID({
    collection: USERS_SLUG,
    depth: 0,
    disableErrors: true,
    id: found.user.id,
    overrideAccess: true,
  })
  return user
    ? ({
        ...user,
        _strategy: 'better-auth',
        collection: USERS_SLUG,
      } as NonNullable<PayloadRequest['user']>)
    : null
}

/**
 * The two hooks of `@payloadcms/plugin-mcp`'s built-in OAuth server
 * (`oauth: { type: 'builtin', ...agentSessionTokens }`), backed by a Better
 * Auth session of the person who clicks Allow: their AI agent acts as them
 * until the session ends, and they end it from their Active sessions.
 */
export const agentSessionTokens = { authenticate, issueToken }
