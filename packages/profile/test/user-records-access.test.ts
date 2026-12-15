import { describe, expect, it } from 'vitest'

import type { Access, Config } from 'payload'

import { canManageUserRecords, canWriteUserRecords } from '../src/access'
import { createUserDocumentsCollection } from '../src/collections/user-documents/create-user-documents-collection'
import { UserNotes } from '../src/collections/user-notes/user-notes'
import {
  profileOptionsStore,
  resolveProfileOptions,
  type ProfileAccess,
} from '../src/options'
import { PROFILE_PERMISSIONS } from '../src/roles'

// Who reaches the records kept about people: notes and documents. Each
// person holds the permissions they are listed with.

type Permission = keyof ProfileAccess

const held =
  (name: string): ProfileAccess[Permission] =>
  ({ req }) =>
    Boolean((req.user as { holds?: string[] } | null)?.holds?.includes(name))

const config = { custom: {} } as unknown as Config
profileOptionsStore.remember(
  config,
  resolveProfileOptions({
    access: Object.fromEntries(
      Object.keys(PROFILE_PERMISSIONS).map((name) => [name, held(name)]),
    ) as ProfileAccess,
  }),
)

const asking = (user: null | { holds: Permission[]; id: number }) =>
  ({ req: { payload: { config }, user } }) as Parameters<Access>[0]

const nobody = asking(null)
const member = asking({ holds: [], id: 3 })
const writer = asking({ holds: ['writeUserRecords'], id: 7 })
const manager = asking({ holds: ['manageUserRecords'], id: 9 })

const documents = createUserDocumentsCollection()

describe('the records kept about people', () => {
  it('are written by whoever writes or manages them, and managed only by whoever manages them', () => {
    expect(
      [nobody, member, writer, manager].map((args) =>
        canWriteUserRecords(args),
      ),
    ).toEqual([false, false, true, true])
    expect(
      [nobody, member, writer, manager].map((args) =>
        canManageUserRecords(args),
      ),
    ).toEqual([false, false, false, true])
  })

  it('show every note to whoever writes them, and a member their own visible ones', async () => {
    const read = UserNotes.access!.read!
    expect(await read(nobody)).toBe(false)
    expect(await read(member)).toEqual({
      and: [{ user: { equals: 3 } }, { visibleToSubject: { equals: true } }],
    })
    expect(await read(writer)).toBe(true)
    expect(await read(manager)).toBe(true)
  })

  it('let a note be changed by whoever manages them, and by its writer only', async () => {
    const update = UserNotes.access!.update!
    expect(await update(nobody)).toBe(false)
    expect(await update(member)).toBe(false)
    expect(await update(writer)).toEqual({
      'createdBy.value': { equals: 7 },
    })
    expect(await update(manager)).toBe(true)
  })

  it('show every document to whoever writes them, and a member their own', async () => {
    const read = documents.access!.read!
    expect(await read(nobody)).toBe(false)
    expect(await read(member)).toEqual({ owner: { equals: 3 } })
    expect(await read(writer)).toBe(true)
    expect(await read(manager)).toBe(true)
  })
})
