import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { readGlobal } from '../../src/globals/read-global'

/**
 * The site reads a global as a visitor does. The header goes whole to a
 * client component on every page, so a read that bypassed access would put
 * whatever it populated (the account of whoever last edited it, through
 * Payload's `updatedBy`) into every page a visitor loads.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a global as the site reads it', () => {
  it('names the header’s last editor by id, never by their account', async () => {
    const editor = await payload.create({
      collection: 'users',
      data: {
        email: `header-editor-${stamp}@example.test`,
        name: 'Header Editor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const header = await payload.findGlobal({
      slug: 'header',
      depth: 0,
      overrideAccess: true,
    })
    await payload.updateGlobal({
      slug: 'header',
      data: { navItems: header.navItems ?? [] } as never,
      overrideAccess: true,
      user: { ...editor, collection: 'users' } as never,
    })

    const read = (await readGlobal(payload, 'header', 'en', 1)) as {
      updatedBy?: unknown
    }

    expect(read.updatedBy).toEqual({ relationTo: 'users', value: editor.id })
    expect(JSON.stringify(read)).not.toContain(editor.email)
  })
})
