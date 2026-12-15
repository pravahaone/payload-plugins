import { describe, expect, it, vi } from 'vitest'

import { hashToken } from '@pravahaone/shared/payload'

import { confirmAccountDeletionEndpoint } from '../src/users/endpoints/confirm-account-deletion'
import { requestAccountDeletionEndpoint } from '../src/users/endpoints/request-account-deletion'
import { getAnswer } from './answer'

// While an undo link for an email change is live, closing the account would
// kill the one way back for whoever did not make the change.

const DAY = 24 * 60 * 60 * 1000
const live = new Date(Date.now() + DAY).toISOString()
const stepUp = vi.fn()

vi.mock('../src/account/step-up', () => ({
  countStepUpFailure: vi.fn(),
  clearStepUpFailures: vi.fn(),
  stepUp: (...args: unknown[]) => stepUp(...args),
}))

vi.mock('../src/account/user-emails', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/account/user-emails')>()),
  listEmailRows: async () => [
    { address: 'new@example.test', isPrimary: true },
    { address: 'old@example.test', revertTokenExpiresAt: live },
  ],
}))

const getKey = async (response: Response) =>
  (
    (await response.json()) as {
      errors?: { data?: { refusal?: { key: string } } }[]
    }
  ).errors?.[0]?.data?.refusal?.key

describe('closing an account while an undo link is live', () => {
  it('is refused when asked for', async () => {
    const response = await getAnswer(
      requestAccountDeletionEndpoint.handler({
        data: {},
        payload: {},
        user: { id: 'member' },
      } as never),
    )
    expect(response.status).toBe(409)
    expect(await getKey(response)).toBe('profile.refusals.undoLinkHoldsClosing')
    expect(stepUp).not.toHaveBeenCalled()
  })

  it('is refused when confirmed, if a link was armed since', async () => {
    const update = vi.fn()
    const response = await getAnswer(
      confirmAccountDeletionEndpoint.handler({
        data: { token: 'close-token' },
        payload: {
          findOne: async () => ({
            deletionTokenHash: hashToken('close-token'),
            deletionTokenExpiresAt: live,
            emails: [
              { address: 'old@example.test', revertTokenExpiresAt: live },
            ],
            id: 'member',
          }),
          update,
        },
      } as never),
    )
    expect(response.status).toBe(409)
    expect(await getKey(response)).toBe('profile.refusals.undoLinkHoldsClosing')
    expect(update).not.toHaveBeenCalled()
  })
})
