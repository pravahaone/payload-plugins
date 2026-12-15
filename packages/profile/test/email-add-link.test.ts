import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import {
  getMaskedRequester,
  sendAddEmailLink,
} from '../src/account/email-add-link'

const sent: {
  locale?: string
  url: string
  values?: Record<string, string>
}[] = []

vi.mock('../src/auth/auth-mail', () => ({
  sendAuthMessage: async (
    _payload: unknown,
    message: (typeof sent)[number],
  ) => {
    sent.push(message)
  },
}))
const payload = {
  config: {
    localization: { defaultLocale: 'en', localeCodes: ['en', 'hi'] },
    serverURL: 'https://site.test',
  },
} as unknown as BasePayload

/**
 * The link goes to the asking member's language: one in another would lose
 * its token when the page moves to theirs.
 */
describe('sendAddEmailLink', () => {
  beforeEach(() => {
    sent.length = 0
  })

  it('links the page in the asking account’s language, else the default', async () => {
    await sendAddEmailLink({
      address: 'new@example.test',
      payload,
      preferred: 'hi',
      requester: 'a•••@example.test',
      token: 't/1',
    })
    // A language the site lacks, none, or an empty one: the default.
    for (const preferred of ['xx', null, '', undefined]) {
      await sendAddEmailLink({
        address: 'new@example.test',
        payload,
        preferred,
        requester: 'a•••@example.test',
        token: 't2',
      })
    }
    expect(sent.map(({ locale, url }) => ({ locale, url }))).toEqual([
      {
        locale: 'hi',
        url: 'https://site.test/hi/account/add-email?token=t%2F1',
      },
      ...Array.from({ length: 4 }, () => ({
        locale: 'en',
        url: 'https://site.test/en/account/add-email?token=t2',
      })),
    ])
  })

  it('shows the account that asked by its masked address, never by a name it chose', async () => {
    const account = {
      email: 'sam.r@example.test',
      name: 'Staff notice: call 555 0100',
    }
    const requester = getMaskedRequester(account)
    expect(requester).toBe('s•••@example.test')

    await sendAddEmailLink({
      address: 'new@example.test',
      payload,
      requester,
      token: 't3',
    })
    expect(sent[0]?.values).toEqual({ email: 'new@example.test', requester })
  })
})
