import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  walletBadgeEndpoint,
  walletIconEndpoint,
} from '../src/endpoints/ticket-wallet'
import { badgePng, walletIcon } from '../src/server/wallet/art'

vi.mock('../src/server/wallet/art', () => ({
  applePassImages: vi.fn(),
  badgePng: vi.fn(),
  GOOGLE_LOGO_PIXELS: 660,
  walletIcon: vi.fn(),
}))
vi.mock('@pravahaone/payload-messaging/server', () => ({
  siteEmailContext: async () => ({ theme: { colors: { ink: '#123456' } } }),
}))
vi.mock('../src/options', async (original) => ({
  ...(await original<typeof import('../src/options')>()),
  reservationOptions: () => ({ wallet: { google: {} } }),
}))

const ask = (
  endpoint: typeof walletIconEndpoint,
  { query = '', wallet }: { query?: string; wallet?: string } = {},
) =>
  endpoint.handler({
    payload: { config: { localization: false } },
    routeParams: wallet ? { wallet } : {},
    searchParams: new URLSearchParams(query),
  } as never) as Promise<Response>

describe('the wallet images', () => {
  beforeEach(() => {
    vi.mocked(badgePng).mockReset()
    vi.mocked(walletIcon).mockReset()
  })

  it('draw the icon once per process, and let a shared cache keep it', async () => {
    vi.mocked(walletIcon).mockResolvedValue(Buffer.from('icon'))
    const [first] = [
      await ask(walletIconEndpoint),
      await ask(walletIconEndpoint),
    ]
    expect(walletIcon).toHaveBeenCalledOnce()
    expect(first!.headers.get('Cache-Control')).toContain('s-maxage=86400')
  })

  it('draw a badge once per badge, and again after a drawing that failed', async () => {
    vi.mocked(badgePng)
      .mockRejectedValueOnce(new Error('no fonts'))
      .mockResolvedValue(Buffer.from('badge'))
    const badge = { query: 'format=png&locale=en', wallet: 'google' }
    await expect(ask(walletBadgeEndpoint, badge)).rejects.toThrow('no fonts')
    await ask(walletBadgeEndpoint, badge)
    await ask(walletBadgeEndpoint, badge)
    expect(badgePng).toHaveBeenCalledTimes(2)
  })
})
