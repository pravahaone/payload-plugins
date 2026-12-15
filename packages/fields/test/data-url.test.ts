import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  BasePayload,
  ValidationError,
  type FieldHook,
  type TextFieldSingleValidation,
} from 'payload'

import { decodeDataURL, dataURLField } from '../src/data-url'
import { encryptedField, isEncrypted } from '../src/encrypted'

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const WEBP = [...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 ')]

/** A file of `size` bytes that starts as `head` does. */
const file = (head: number[], size = 64) =>
  Buffer.concat([Buffer.from(head), Buffer.alloc(size - head.length, 7)])
const url = (type: string, bytes: Buffer) =>
  `data:${type};base64,${bytes.toString('base64')}`

const payload = new BasePayload()
/** Payload's `t`, answering the key and what it was given to word. */
const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key
const req = { payload, t }
const options = (previousValue?: unknown) => ({ previousValue, req }) as never
const hookArgs = (value: unknown, previousValue?: unknown) =>
  ({
    collection: { slug: 'entities' },
    path: ['signature'],
    previousValue,
    req,
    value,
  }) as never
const INVALID =
  'payload-fields:dataURLInvalid {"size":0,"types":"PNG, JPEG, WEBP"}'
const TOO_LARGE =
  'payload-fields:dataURLTooLarge {"size":0,"types":"PNG, JPEG, WEBP"}'
const TYPE_REFUSED =
  'payload-fields:dataURLTypeRefused {"size":0,"types":"PNG, JPEG, WEBP"}'

const run = async (hooks: FieldHook[] | undefined, value: unknown) => {
  let current = value
  for (const hook of hooks ?? []) current = await hook(hookArgs(current))
  return current
}

describe('the data-URL field', () => {
  const field = dataURLField({ name: 'signature', maxBytes: 100 })
  const validate = field.validate as TextFieldSingleValidation
  const store = (value: unknown, previousValue?: unknown) =>
    (field.hooks!.beforeChange![0] as FieldHook)(hookArgs(value, previousValue))

  it('takes a PNG, a JPEG and a WebP, known by their bytes', async () => {
    for (const [type, head] of [
      ['image/png', PNG],
      ['image/jpeg', JPEG],
      ['image/webp', WEBP],
    ] as const) {
      const value = url(type, file(head))
      expect(validate(value, options())).toBe(true)
      expect(await store(value)).toBe(value)
    }
  })

  it('refuses each rule on validate and again before it stores, for a write that skipped validate', async () => {
    const png = file(PNG, 64)
    const unpadded = url('image/png', png).replace(/=+$/, '')
    const refused: [string, string][] = [
      [url('image/jpeg', png), TYPE_REFUSED],
      [
        url('image/svg+xml', Buffer.from('<svg onload="alert(1)"/>')),
        TYPE_REFUSED,
      ],
      [unpadded, INVALID],
      [url('image/png', file(PNG, 101)), TOO_LARGE],
      ['data:image/png,plain', INVALID],
      ['https://example.org/a.png', INVALID],
    ]
    for (const [value, refusal] of refused) {
      expect(validate(value, options())).toBe(refusal)
      await expect(store(value)).rejects.toBeInstanceOf(ValidationError)
    }
    expect(validate(url('image/png', file(PNG, 100)), options())).toBe(true)
  })

  it('refuses a type the field does not allow', () => {
    const pngOnly = dataURLField({ name: 'logo', mimeTypes: ['image/png'] })

    expect(
      (pngOnly.validate as TextFieldSingleValidation)(
        url('image/jpeg', file(JPEG)),
        options(),
      ),
    ).toBe('payload-fields:dataURLTypeRefused {"size":128,"types":"PNG"}')
  })

  it('does not check again a file the save left as it was, so a narrower rule holds new files only', async () => {
    const pngOnly = dataURLField({ name: 'logo', mimeTypes: ['image/png'] })
    const jpeg = url('image/jpeg', file(JPEG))

    expect(
      (pngOnly.validate as TextFieldSingleValidation)(jpeg, options(jpeg)),
    ).toBe(true)
    expect(
      await (pngOnly.hooks!.beforeChange![0] as FieldHook)(
        hookArgs(jpeg, jpeg),
      ),
    ).toBe(jpeg)
  })

  it('refuses at config a type it cannot recognize by content', () => {
    expect(() =>
      dataURLField({ name: 'logo', mimeTypes: ['image/svg+xml'] as never }),
    ).toThrow(
      new Error(
        'dataURLField: "logo" cannot recognize image/svg+xml by content; use image/png, image/jpeg, image/webp.',
      ),
    )
  })

  it("runs a new file through the app's normalize and checks its result again", async () => {
    const jpeg = file(JPEG)
    const normalized = dataURLField({
      name: 'signature',
      normalize: async () => ({ bytes: jpeg, mimeType: 'image/jpeg' }),
    })
    const broken = dataURLField({
      name: 'signature',
      normalize: async () => ({ bytes: jpeg, mimeType: 'image/png' }),
    })
    const png = url('image/png', file(PNG))

    expect(await run(normalized.hooks?.beforeChange, png)).toBe(
      url('image/jpeg', jpeg),
    )
    await expect(run(broken.hooks?.beforeChange, png)).rejects.toBeInstanceOf(
      ValidationError,
    )
    // A file already stored is not normalized again on another save.
    expect(
      await (normalized.hooks!.beforeChange![0] as FieldHook)(
        hookArgs(png, png),
      ),
    ).toBe(png)
  })

  it('stores an empty value as null', async () => {
    for (const value of [null, undefined, '']) {
      expect(await store(value)).toBeNull()
    }
  })

  it('names its panel component by import-map path', () => {
    expect(field.admin?.components?.Field).toEqual({
      clientProps: {
        maxBytes: 100,
        mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      },
      path: '@pravahaone/payload-fields/data-url/client#DataURLInput',
    })
  })
})

describe('decodeDataURL', () => {
  it("answers a stored value's file, and undefined for anything else", () => {
    const png = file(PNG)

    expect(decodeDataURL(url('image/png', png))).toEqual({
      bytes: png,
      mimeType: 'image/png',
    })
    for (const value of [
      null,
      42,
      'v1:abc',
      url('image/jpeg', png),
      url('image/svg+xml', Buffer.from('<svg/>')),
    ]) {
      expect(decodeDataURL(value)).toBeUndefined()
    }
  })
})

describe('an encrypted data-URL field', () => {
  const key = randomBytes(32).toString('base64')
  const field = encryptedField(dataURLField({ name: 'signature' }), {
    keys: () => [key],
  })

  it('validates the plaintext, stores the envelope and reads the data URL back', async () => {
    const value = url('image/webp', file(WEBP))
    const stored = await run(field.hooks?.beforeChange, value)

    // Payload validates after the beforeChange hooks, so validate is handed the envelope.
    expect(
      (field.validate as TextFieldSingleValidation)(
        stored as string,
        { req: { payload } } as never,
      ),
    ).toBe(true)
    expect(isEncrypted(stored)).toBe(true)
    expect(String(stored)).not.toContain('base64')
    expect(await run(field.hooks?.afterRead, stored)).toBe(value)
    await expect(
      run(field.hooks?.beforeChange, url('image/png', file(WEBP))),
    ).rejects.toBeInstanceOf(ValidationError)
  })
})
