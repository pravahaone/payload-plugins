import { describe, expect, it, vi } from 'vitest'

// The site installs `stripe` only when it charges through Stripe; the
// package's main entry must load without it.
vi.mock('stripe', () => {
  throw new Error('the main entry loaded the stripe SDK')
})

describe('the main entry', () => {
  // Loading the whole entry takes longer than vitest's five seconds while
  // the workspace's suites run side by side.
  it('loads without the stripe SDK', { timeout: 60_000 }, async () => {
    await expect(import('../src')).resolves.toHaveProperty('paymentPlugin')
  })
})
