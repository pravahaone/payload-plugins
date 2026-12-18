import { describe, expect, it, vi } from 'vitest'

import { assertCanSubmitForm } from '../src/forms/assert-can-submit-form'
import { resolveContentOptions } from '../src/options'

type Args = Parameters<typeof assertCanSubmitForm>[0]

/** A contact form with a Country field and a required State field. */
const FIELDS = [
  { blockType: 'text', name: 'name', required: true },
  { blockType: 'country', name: 'country', required: true },
  { blockType: 'state', name: 'state', required: true },
]

const submit = (answers: { field: string; value: string }[]) => {
  const req = {
    data: {},
    headers: new Headers(),
    payload: {
      collections: {},
      config: {
        custom: { 'pravaha.content': resolveContentOptions({}) },
      },
      count: vi.fn(async () => ({ totalDocs: 0 })),
      db: { updateOne: vi.fn(async () => ({ id: 7 })) },
      findByID: vi.fn(async () => ({ emails: [], fields: FIELDS })),
      logger: { warn: vi.fn() },
    },
    payloadAPI: 'REST',
    transactionID: 1,
    user: null,
  }
  return assertCanSubmitForm({
    collection: {} as Args['collection'],
    context: {},
    data: { form: 7, submissionData: answers },
    operation: 'create',
    req: req as unknown as Args['req'],
  } as Args)
}

describe('a form with a required State field', () => {
  it('is sent from a country with no states, where the page hides the field', async () => {
    // Control: a US visitor who gives a state is let through.
    await expect(
      submit([
        { field: 'name', value: 'Ada' },
        { field: 'country', value: 'US' },
        { field: 'state', value: 'CA' },
      ]),
    ).resolves.not.toThrow()
    // Singapore and the United Kingdom have no region in lib-address, so
    // state-field.tsx hides the field and drops "required"; the page posts ''.
    for (const country of ['SG', 'GB']) {
      await expect(
        submit([
          { field: 'name', value: 'Ada' },
          { field: 'country', value: country },
          { field: 'state', value: '' },
        ]),
        country,
      ).resolves.not.toThrow()
    }
  })
})
