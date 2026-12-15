import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getGlobalAsVisitor } from '../../src/globals/get-global-as-visitor'

/**
 * The site reads a global as a visitor does, so a read that bypassed
 * access would put whatever it populated, such as the account of whoever
 * last edited it, into every page a visitor loads.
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
  it('names the header’s last editor to nobody it is read for', async () => {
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

    const read = (await getGlobalAsVisitor(payload, 'header', 'en', 1)) as {
      updatedBy?: unknown
    }

    expect(read.updatedBy).toBeUndefined()
    expect(JSON.stringify(read)).not.toContain(String(editor.id))
  })
})
