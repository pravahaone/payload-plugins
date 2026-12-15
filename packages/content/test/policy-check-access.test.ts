import { describe, expect, it, vi } from 'vitest'

import type { Config, PayloadRequest } from 'payload'

import { canUpdateLegalDocuments } from '../src/access'
import { policyCheckEndpoint } from '../src/legal/policy-check'
import {
  contentOptionsStore,
  resolveContentOptions,
  type ContentAccess,
} from '../src/options'
import { CONTENT_PERMISSIONS } from '../src/permissions'

vi.mock('../src/legal/check', async (original) => ({
  ...(await original<typeof import('../src/legal/check')>()),
  checkLegalDocuments: async () => [],
}))

// The legal documents' sidebar check answers only whoever keeps the legal
// text, and tells anyone else nothing rather than refusing.

const held =
  (name: string): ContentAccess[keyof ContentAccess] =>
  ({ req }) =>
    Boolean((req.user as { holds?: string[] } | null)?.holds?.includes(name))

const config = { custom: {} } as unknown as Config
contentOptionsStore.remember(
  config,
  resolveContentOptions({
    access: Object.fromEntries(
      Object.keys(CONTENT_PERMISSIONS).map((name) => [name, held(name)]),
    ) as ContentAccess,
    notify: { legal: () => [] },
  }),
)

const request = (holds: (keyof ContentAccess)[] | null) =>
  ({
    i18n: { t: (key: string) => key },
    payload: { config },
    searchParams: new URLSearchParams(),
    user: holds && { holds, id: 7 },
  }) as unknown as PayloadRequest

const keeper = request(['updateLegalDocuments'])
const manager = request(['manageLegalDocuments'])
const author = request(['managePosts'])

describe("the legal documents' policy check", () => {
  it('is for whoever updates the legal documents', () => {
    expect(
      [request(null), author, manager, keeper].map((req) =>
        canUpdateLegalDocuments({ req } as never),
      ),
    ).toEqual([false, false, false, true])
  })

  it('tells anyone else nothing, and the keeper that they keep the text', async () => {
    for (const req of [request(null), author, manager]) {
      const answer = await policyCheckEndpoint.handler(req)
      expect(await answer.json()).toEqual({ documents: [], keeps: false })
    }
    const answer = await policyCheckEndpoint.handler(keeper)
    expect(await answer.json()).toMatchObject({ keeps: true })
  })
})
