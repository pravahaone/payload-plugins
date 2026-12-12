import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import { BasePayload, type FieldHook, type TextField } from 'payload'

import {
  decryptValue,
  encryptedField,
  encryptValue,
  isEncrypted,
} from '../src/encrypted'

/**
 * The policy the field adds to Payload's `encrypt` and `decrypt`: which key
 * writes, which keys read, how it fails, and where its hooks sit. The cipher
 * and the envelope are Payload's and tested there.
 */

const newKey = () => randomBytes(32).toString('base64')
const KEY_A = newKey()
const KEY_B = newKey()
const payload = new BasePayload()

describe('encryptValue and decryptValue', () => {
  it("round-trip in Payload's authenticated envelope, with no plaintext in it", () => {
    const stored = encryptValue('1985-03-15', payload, [KEY_A])

    expect(stored).toMatch(/^v1:[0-9a-f]{16}:/)
    // The whole plaintext: four digits can turn up in random ciphertext.
    expect(stored).not.toContain('1985-03-15')
    expect(isEncrypted(stored)).toBe(true)
    expect(decryptValue(stored, payload, [KEY_A])).toBe('1985-03-15')
  })

  it('give a year alone and a whole date envelopes of one length', () => {
    const lengths = ['1985', '--03-15', '1985-03-15'].map(
      (value) => encryptValue(value, payload, [KEY_A]).length,
    )
    expect(new Set(lengths).size).toBe(1)
    expect(
      decryptValue(encryptValue('1985', payload, [KEY_A]), payload, [KEY_A]),
    ).toBe('1985')
    // A value stored before the padding reads as it was written.
    expect(
      decryptValue(payload.encrypt('1985', { secret: KEY_A }), payload, [
        KEY_A,
      ]),
    ).toBe('1985')
  })

  it('write with the first key and read with every one, so a key is rotated by putting the new one first', () => {
    const underA = encryptValue('1985-03-15', payload, [KEY_A])

    expect(decryptValue(underA, payload, [KEY_B, KEY_A])).toBe('1985-03-15')
    const underB = encryptValue('2000-01-01', payload, [KEY_B, KEY_A])
    expect(decryptValue(underB, payload, [KEY_B])).toBe('2000-01-01')
    expect(decryptValue(underB, payload, [KEY_A])).toBeNull()
  })

  it("are keyed apart from the instance's own secret", () => {
    const stored = encryptValue('1985-03-15', payload, [KEY_A])

    expect(() =>
      payload.decrypt(stored, { secret: 'the-payload-secret' }),
    ).toThrow()
  })

  it('read a value no key opens, or one altered in the database, as unset, and never throw', () => {
    const stored = encryptValue('1985-03-15', payload, [KEY_A])
    const parts = stored.split(':')
    const last = parts[4]!
    parts[4] = (last[0] === 'a' ? 'b' : 'a') + last.slice(1)

    expect(decryptValue(stored, payload, [KEY_B])).toBeNull()
    expect(decryptValue(parts.join(':'), payload, [KEY_A])).toBeNull()
    expect(decryptValue(stored, payload, [])).toBeNull()
  })

  it('read anything but an envelope as unset, without handing it to the unauthenticated legacy path', () => {
    for (const value of [null, undefined, 1985, '1985-03-15', 'enc.a1.x.y.z']) {
      expect(decryptValue(value, payload, [KEY_A])).toBeNull()
    }
    expect(decryptValue('0'.repeat(48), payload, [KEY_A])).toBeNull()
  })

  it('refuse to write under a key shorter than 32 characters, which HKDF does not stretch', () => {
    expect(() =>
      encryptValue('1985-03-15', payload, ['a-password', KEY_A]),
    ).toThrow(
      new Error(
        'The first encryption key is shorter than 32 characters; make one with openssl rand -base64 32.',
      ),
    )
  })

  it('read as unset, without throwing, when the keys are malformed', () => {
    const stored = encryptValue('1985-03-15', payload, [KEY_A])

    expect(() => decryptValue(stored, payload, ['a-password'])).not.toThrow()
    expect(decryptValue(stored, payload, ['a-password'])).toBeNull()
  })

  it('refuse to write without a key rather than store plaintext', () => {
    expect(() => encryptValue('1985-03-15', payload, [])).toThrow(
      /no encryption key/,
    )
  })

  it('encrypt a value that looks like an envelope too, so a caller cannot hand one in to be opened', () => {
    const stolen = encryptValue('1985-03-15', payload, [KEY_A])
    const stored = encryptValue(stolen, payload, [KEY_A])

    expect(stored).not.toBe(stolen)
    expect(decryptValue(stored, payload, [KEY_A])).toBe(stolen)
    expect(
      decryptValue(encryptValue('v1: a note', payload, [KEY_A]), payload, [
        KEY_A,
      ]),
    ).toBe('v1: a note')
  })
})

describe('the encrypted field', () => {
  const req = { payload } as never
  const seen: unknown[] = []
  const keys = () => [KEY_A]
  const field = encryptedField(
    {
      name: 'secret',
      type: 'text',
      hooks: {
        beforeChange: [({ value }) => (seen.push(value), value)],
        afterRead: [({ value }) => (seen.push(value), value)],
      },
    },
    { keys },
  )
  const run = (hooks: FieldHook[] | undefined, value: unknown) =>
    (hooks ?? []).reduce<unknown>(
      (current, hook) => hook({ req, value: current } as never),
      value,
    )

  it("encrypts after the field's own beforeChange and decrypts before its own afterRead, so both see plaintext", () => {
    seen.length = 0
    const stored = run(field.hooks?.beforeChange, '1985-03-15')

    expect(isEncrypted(stored)).toBe(true)
    expect(run(field.hooks?.afterRead, stored)).toBe('1985-03-15')
    expect(seen).toEqual(['1985-03-15', '1985-03-15'])
  })

  it('validates the plaintext where Payload hands validate the value its beforeChange hooks stored', async () => {
    const checked: unknown[] = []
    const validated = encryptedField(
      {
        name: 'secret',
        type: 'text',
        validate: (value) => (checked.push(value), value === 'ok' || 'no'),
      },
      { keys },
    )
    const stored = run(validated.hooks?.beforeChange, 'ok')
    const validate = validated.validate as (
      value: unknown,
      options: unknown,
    ) => unknown

    expect(await validate(stored, { req })).toBe(true)
    expect(await validate('ok', { req })).toBe(true)
    expect(checked).toEqual(['ok', 'ok'])
    // Without its own, Payload's: a ciphertext over `maxLength` is not refused for its length.
    const bounded = encryptedField(
      { name: 'secret', type: 'text', maxLength: 20 },
      { keys },
    )
    const short = run(bounded.hooks?.beforeChange, 'short')
    expect(
      await (bounded.validate as typeof validate)(short, {
        maxLength: 20,
        req: { ...(req as object), t: (key: string) => key },
      }),
    ).toBe(true)
  })

  it('keeps a stored value no key opens when a save leaves it unsent, and clears one a key opens', () => {
    const lost = encryptValue('1985-03-15', payload, [KEY_B])
    const opened = encryptValue('1985-03-15', payload, [KEY_A])
    const encrypt = field.hooks?.beforeChange?.at(-1) as FieldHook
    const save = (stored: string) =>
      encrypt({
        req,
        siblingDocWithLocales: { secret: stored },
        value: null,
      } as never)

    expect(save(lost)).toBe(lost)
    expect(save(opened)).toBeNull()
  })

  it('stores and reads an empty value as null, never the ciphertext of an empty string', () => {
    for (const value of [null, undefined, '']) {
      expect(run(field.hooks?.beforeChange, value)).toBeNull()
      expect(run(field.hooks?.afterRead, value)).toBeNull()
    }
  })

  it('reads the keys on each call', () => {
    let current = [KEY_A]
    const rotating = encryptedField(
      { name: 'secret', type: 'text' },
      { keys: () => current },
    )
    const underA = run(rotating.hooks?.beforeChange, 'x')
    current = [KEY_B]

    expect(run(rotating.hooks?.afterRead, underA)).toBeNull()
  })

  it('stays a plain text column with nothing that queries its value, and offers no column, filter or group-by', () => {
    expect(field.type).toBe('text')
    expect(field).not.toHaveProperty('index')
    expect(field).not.toHaveProperty('unique')
    expect(field).not.toHaveProperty('hasMany')
    expect(field).not.toHaveProperty('dbName')
    expect(field.admin?.disabled).toEqual({
      column: true,
      filter: true,
      groupBy: true,
    })
  })

  it('refuses index, unique and hasMany at config', () => {
    const base: TextField = { name: 'secret', type: 'text' }
    for (const option of [
      { index: true },
      { unique: true },
      { hasMany: true },
      { localized: true },
    ]) {
      expect(() =>
        encryptedField({ ...base, ...option } as TextField, { keys }),
      ).toThrow(/ciphertext cannot honor/)
    }
  })
})
