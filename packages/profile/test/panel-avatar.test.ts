import { describe, expect, it } from 'vitest'

import { profilePlugin } from '../src/plugin'
import { testPermissions } from './options'

const getAvatar = async (gravatar: boolean, admin?: { avatar: 'gravatar' }) =>
  (
    await profilePlugin({ access: testPermissions, avatars: { gravatar } })({
      admin,
      db: { defaultIDType: 'text' },
    } as never)
  ).admin?.avatar

describe("the panel's account picture", () => {
  it("is Payload's own unless Gravatar is on", async () => {
    expect(await getAvatar(false)).toBe('default')
    expect(await getAvatar(true)).toBe('gravatar')
  })

  it('keeps an avatar the site set', async () => {
    expect(await getAvatar(false, { avatar: 'gravatar' })).toBe('gravatar')
  })
})
