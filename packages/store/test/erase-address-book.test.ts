import { describe, expect, it, vi } from 'vitest'

import { eraseAddressBook } from '../src/users/extend'

// An erased account's address book goes with it.

const save = (data: object, originalDoc?: object, operation = 'update') => {
  const remove = vi.fn(async () => ({ docs: [], errors: [] }))
  const saving = eraseAddressBook({
    data,
    operation,
    originalDoc,
    req: { context: {}, payload: { delete: remove } },
  } as never)
  return { remove, saving }
}

describe("an erased account's address book", () => {
  it('is deleted when the account is erased', async () => {
    const { remove, saving } = save({ erasedAt: 'now' }, { id: 7 })
    await saving
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'addresses',
        where: { customer: { equals: 7 } },
      }),
    )
  })

  it('is left on any other save, and on an erasure run again', async () => {
    for (const [data, originalDoc] of [
      [{ name: 'Pat' }, { id: 7 }],
      [{ erasedAt: 'now' }, { erasedAt: 'then', id: 7 }],
    ] as const) {
      const { remove, saving } = save(data, originalDoc)
      await saving
      expect(remove).not.toHaveBeenCalled()
    }
  })
})
