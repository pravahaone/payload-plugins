import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ log: [] as string[], started: true }))

vi.mock('payload', () => ({
  commitTransaction: async () => calls.log.push('commit'),
  initTransaction: async () => {
    calls.log.push('init')
    return calls.started
  },
  killTransaction: async () => calls.log.push('kill'),
}))

const { withTransaction } = await import('../src/payload/with-transaction')

const req = {} as never

beforeEach(() => {
  calls.log = []
  calls.started = true
})

describe('withTransaction', () => {
  it('commits the work it started and returns its result', async () => {
    expect(await withTransaction(req, async () => 'done')).toBe('done')
    expect(calls.log).toEqual(['init', 'commit'])
  })

  it('kills the transaction when the work throws, and rethrows', async () => {
    await expect(
      withTransaction(req, async () => {
        throw new Error('refused')
      }),
    ).rejects.toThrow('refused')
    expect(calls.log).toEqual(['init', 'kill'])
  })

  it('leaves a transaction it joined to its owner', async () => {
    calls.started = false
    await withTransaction(req, async () => 'done')
    await withTransaction(req, async () => {
      throw new Error('refused')
    }).catch(() => undefined)
    expect(calls.log).toEqual(['init', 'init'])
  })
})
