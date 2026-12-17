import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { sendAccountDeletionConfirmationEmail } from '../src/account/account-deletion'
import { sendAddEmailLink } from '../src/account/email-add-link'
import { sendEmailChangeRevertNotice } from '../src/account/email-change-revert'
import { sendMergeConfirmationEmail } from '../src/account/merge-requests'
import { sendInvitation } from '../src/account/relationship-invitations'

const sent: { url: string }[] = []

vi.mock('../src/auth/auth-mail', () => ({
  sendAuthMessage: async (_payload: unknown, message: { url: string }) => {
    sent.push(message)
  },
}))
vi.mock('../src/email/email-locale', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/email/email-locale')>()),
  getPreferredLocaleByEmail: async () => 'es',
}))

const payload = {
  config: {
    localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
    serverURL: 'https://site.test',
  },
} as unknown as BasePayload

/**
 * Whoever opens a mailed link may have no session in that browser, so each
 * page stands with the sign-in pages under `/auth/`, outside the account.
 */
describe('a mailed link', () => {
  beforeEach(() => {
    sent.length = 0
  })

  it('opens a page under /auth/, in the reader’s language, with its token', async () => {
    await sendAddEmailLink({
      address: 'new@example.test',
      payload,
      preferred: 'es',
      requester: 'a•••@example.test',
      token: 't/1',
    })
    await sendEmailChangeRevertNotice({
      newEmail: 'new@example.test',
      payload,
      previousAddress: 'old@example.test',
      token: 't/2',
    })
    await sendAccountDeletionConfirmationEmail({
      payload,
      to: 'pat@example.test',
      token: 't/3',
    })
    await sendMergeConfirmationEmail({
      mergeRequestId: 7,
      otherEmail: 'other@example.test',
      payload,
      side: 'survivor',
      to: 'pat@example.test',
      token: 't4',
    })
    await sendInvitation({
      hasAccount: false,
      locale: 'es',
      payload,
      requester: 'a•••@example.test',
      to: 'kin@example.test',
      token: 't/5',
      type: 'spouse' as never,
    })

    expect(sent.map(({ url }) => url)).toEqual([
      'https://site.test/es/auth/add-email?token=t%2F1',
      'https://site.test/es/auth/revert-email?token=t%2F2',
      'https://site.test/es/auth/delete-account/confirm?token=t%2F3',
      'https://site.test/es/auth/merge/confirm?by=staff&requestId=7&side=survivor&token=t4',
      'https://site.test/es/auth/invitation?token=t%2F5',
    ])
  })
})
