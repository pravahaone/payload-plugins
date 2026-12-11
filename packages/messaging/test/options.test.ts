import { describe, expect, it, vi } from 'vitest'

import type { Config } from 'payload'

import { NEUTRAL_THEME } from '../src/email/theme'
import { resolveMessagingOptions } from '../src/options'
import { messagingPlugin } from '../src/plugin'

describe('resolveMessagingOptions()', () => {
  it('defaults to no bulk mailer, no sender and no sink, and keeps failed mail 30 days', () => {
    const resolved = resolveMessagingOptions()
    expect(resolved.mail).toEqual({
      bulk: undefined,
      failedJobDays: 30,
      sender: { address: undefined, name: undefined },
      sink: undefined,
    })
    expect(resolved.site.identity).toBeUndefined()
    expect(resolved.site.look(new Date())).toBe(NEUTRAL_THEME)
  })

  it('takes the look as given, fixed or by the moment, and trims what it is given', () => {
    const fixed = { ...NEUTRAL_THEME, radius: 0 }
    const resolved = resolveMessagingOptions({
      mail: { sender: { name: ' Site ' } },
      site: { theme: fixed },
    })
    expect(resolved.site.name).toBeUndefined()
    expect(resolved.site.look(new Date())).toBe(fixed)
    expect(resolved.mail.sender.name).toBe('Site')
    const seasonal = resolveMessagingOptions({
      site: {
        theme: (now) => ({ ...NEUTRAL_THEME, radius: now.getUTCMonth() }),
      },
    })
    expect(seasonal.site.look(new Date(Date.UTC(2026, 11, 1))).radius).toBe(11)
  })
})

describe('the site’s address', () => {
  it('is Payload’s serverURL, said missing at init', async () => {
    // A site's config as far as the plugin reads it.
    const configAt = (serverURL: string) =>
      ({ collections: [], plugins: [], serverURL }) as unknown as Config
    const boot = async (serverURL: string) => {
      const warn = vi.fn()
      const built = await messagingPlugin()(configAt(serverURL))
      await built.onInit?.({ config: { serverURL }, logger: { warn } } as never)
      return warn.mock.calls.filter(([message]) =>
        String(message).includes('serverURL'),
      )
    }
    expect(await boot('https://example.org')).toEqual([])
    expect(await boot('')).toEqual([
      [expect.stringMatching(/serverURL is not set/)],
    ])
  })
})
