import { describe, expect, it } from 'vitest'

import { profilePlugin } from '../src/plugin'
import { testPermissions } from './options'

const getProviders = async (disabled: boolean) =>
  (
    await profilePlugin({ access: testPermissions, disabled })({
      admin: { components: { providers: ['/own#Provider'] } },
      db: { defaultIDType: 'text' },
    } as never)
  ).admin?.components?.providers

describe('AdminUserSync', () => {
  it("is an admin provider after the app's own", async () => {
    expect(await getProviders(false)).toEqual([
      '/own#Provider',
      '@pravahaone/payload-profile/client#AdminUserSync',
    ])
  })

  it('is left out with `disabled`', async () => {
    expect(await getProviders(true)).toEqual(['/own#Provider'])
  })
})
