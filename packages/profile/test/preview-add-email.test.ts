import { describe, expect, it, vi } from 'vitest'

import { hashToken } from '@pravahaone/shared/payload'

import { confirmAddEmailEndpoint } from '../src/users/endpoints/confirm-add-email'
import { previewAddEmailEndpoint } from '../src/users/endpoints/preview-add-email'
import { getAnswer } from './answer'

// The stand-in Payload keeps no transaction and locks no row; that the
// writes take one is the integration suite's to show.
vi.mock('@pravahaone/shared/payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pravahaone/shared/payload')>()),
  lockRow: async () => undefined,
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

// The page a mailed link opens shows who asked before anything is
// confirmed, and learns nothing from a link that is not live.

const HOUR_MS = 60 * 60 * 1000

const makeReq = ({
  owner = {},
  tokenExpiresAt = new Date(Date.now() + HOUR_MS).toISOString(),
}: { owner?: Record<string, unknown>; tokenExpiresAt?: string } = {}) => {
  const pending = {
    id: 'link-1',
    address: 'pat@example.test',
    owner: 'member-1',
    tokenExpiresAt,
    tokenHash: hashToken('live-token'),
  }
  const account = {
    id: 'member-1',
    email: 'sam.r@example.test',
    emails: [{ address: 'sam.r@example.test', isPrimary: true }],
    name: 'Sam R.',
    ...owner,
  }

  const payload = {
    create: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
    findOne: vi.fn(
      async ({
        collection,
        where,
      }: {
        collection: string
        where: Record<string, { equals: string }>
      }) => {
        if (collection === 'pending-email-links') {
          return where.tokenHash?.equals === pending.tokenHash ? pending : null
        }
        // Nobody holds the new address yet; any other read is the account's.
        return 'emails.address' in where ? null : account
      },
    ),
    findByID: vi.fn().mockResolvedValue(account),
    logger: { error: vi.fn(), info: vi.fn() },
    update: vi.fn().mockResolvedValue({}),
  }

  return {
    payload,
    req: (token: string) => ({ context: {}, data: { token }, payload }),
  }
}

const preview = (req: unknown) =>
  getAnswer(previewAddEmailEndpoint.handler(req as never))
const confirm = (req: unknown) =>
  getAnswer(confirmAddEmailEndpoint.handler(req as never))

describe('POST /api/users/preview-add-email', () => {
  it('shows the account that asked by its masked address alone, and changes nothing', async () => {
    const { payload, req } = makeReq()

    const response = await preview(req('live-token'))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      email: 'pat@example.test',
      ok: true,
      requester: 's•••@example.test',
    })
    expect(payload.update).not.toHaveBeenCalled()
    expect(payload.delete).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
  })

  it('says nothing for a link that is unknown, expired, or a closed account’s', async () => {
    const refused = async (response: Response) => {
      expect(response.status).toBe(400)
      const body = await response.json()
      expect(body).toMatchObject({
        errors: [
          { data: { refusal: { key: 'profile.refusals.linkInvalid' } } },
        ],
      })
      expect(JSON.stringify(body)).not.toMatch(/Sam|example\.test/)
    }

    await refused(await preview(makeReq().req('no-such-token')))
    await refused(await preview(makeReq().req('')))
    await refused(
      await preview(
        makeReq({
          tokenExpiresAt: new Date(Date.now() - HOUR_MS).toISOString(),
        }).req('live-token'),
      ),
    )
    await refused(
      await preview(
        makeReq({ owner: { deletedAt: new Date().toISOString() } }).req(
          'live-token',
        ),
      ),
    )
  })
})

describe('POST /api/users/confirm-add-email', () => {
  it('still adds the address for a live link, and refuses one that is not', async () => {
    const live = makeReq()

    expect((await confirm(live.req('live-token'))).status).toBe(200)
    expect(live.payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'users',
        data: {
          emails: [
            { address: 'sam.r@example.test', isPrimary: true },
            { address: 'pat@example.test', isPrimary: false },
          ],
        },
        id: 'member-1',
      }),
    )

    const expired = makeReq({
      tokenExpiresAt: new Date(Date.now() - HOUR_MS).toISOString(),
    })
    expect((await confirm(expired.req('live-token'))).status).toBe(400)
    expect(expired.payload.update).not.toHaveBeenCalled()
  })
})
