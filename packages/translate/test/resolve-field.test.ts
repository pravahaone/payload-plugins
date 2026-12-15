import { describe, expect, it } from 'vitest'

import { resolveField } from '../src/resolve-field'

const translate = async (text: string) => `[${text}]`

describe('resolveField', () => {
  it('translates an empty text leaf and leaves a filled one alone', async () => {
    expect(
      await resolveField({ kind: 'text' }, 'Hello', undefined, translate),
    ).toEqual({
      changed: true,
      value: '[Hello]',
    })
    expect(
      await resolveField({ kind: 'text' }, 'Hello', 'Hola', translate),
    ).toEqual({
      changed: false,
      value: 'Hola',
    })
    expect(
      await resolveField({ kind: 'text' }, '   ', undefined, translate),
    ).toMatchObject({
      changed: false,
    })
  })

  it('patches an array leaf by leaf and keeps the shared structure', async () => {
    const schema = {
      kind: 'array' as const,
      fields: {
        link: {
          kind: 'group' as const,
          fields: { label: { kind: 'text' as const } },
        },
      },
    }
    const source = [
      { id: 'a', link: { label: 'Home', url: '/' } },
      { id: 'b', link: { label: 'About', url: '/about' } },
    ]
    const existing = [
      { id: 'a', link: { label: 'Inicio', url: '/' } },
      { id: 'b', link: { label: null, url: '/about' } },
    ]
    const result = await resolveField(schema, source, existing, translate)
    expect(result.changed).toBe(true)
    expect(result.value).toEqual([
      { id: 'a', link: { label: 'Inicio', url: '/' } },
      { id: 'b', link: { label: '[About]', url: '/about' } },
    ])
  })

  it('translates rich text as one leaf, including embedded block fields', async () => {
    const source = {
      root: {
        type: 'root',
        children: [
          { type: 'paragraph', children: [{ type: 'text', text: 'Body' }] },
          {
            type: 'block',
            fields: {
              blockType: 'banner',
              content: { root: { children: [{ type: 'text', text: 'Note' }] } },
            },
          },
        ],
      },
    }
    const schema = {
      kind: 'richText' as const,
      blocks: { banner: { content: { kind: 'richText' as const } } },
    }
    const result = await resolveField(schema, source, null, translate)
    expect(result.changed).toBe(true)
    expect(JSON.stringify(result.value)).toContain('[Body]')
    expect(JSON.stringify(result.value)).toContain('[Note]')
    expect(await resolveField(schema, source, source, translate)).toMatchObject(
      { changed: false },
    )
  })

  it('keeps rich text a person built from a block alone, and translates a source made only of one', async () => {
    const onlyBlock = {
      root: {
        type: 'root',
        children: [
          {
            type: 'block',
            fields: { blockType: 'banner', content: null, id: 'b1' },
          },
        ],
      },
    }
    const source = {
      root: {
        type: 'root',
        children: [
          { type: 'paragraph', children: [{ type: 'text', text: 'Body' }] },
        ],
      },
    }
    const schema = { kind: 'richText' as const, blocks: {} }
    expect(
      await resolveField(schema, source, onlyBlock, translate),
    ).toMatchObject({ changed: false, value: onlyBlock })
    expect(
      await resolveField(schema, onlyBlock, null, translate),
    ).toMatchObject({ changed: true })
    // An empty field holds one blank paragraph, and is filled.
    const blank = {
      root: { type: 'root', children: [{ type: 'paragraph', children: [] }] },
    }
    expect(await resolveField(schema, source, blank, translate)).toMatchObject({
      changed: true,
    })
  })

  it('translates every leaf anew on a refresh, over what is there', async () => {
    expect(
      await resolveField(
        { kind: 'text' },
        'Hello',
        'Hola',
        translate,
        'refresh',
      ),
    ).toEqual({ changed: true, value: '[Hello]' })
    expect(
      await resolveField({ kind: 'text' }, '', 'Hola', translate, 'refresh'),
    ).toEqual({ changed: false, value: 'Hola' })
    const schema = {
      kind: 'group' as const,
      fields: { label: { kind: 'text' as const } },
    }
    expect(
      await resolveField(
        schema,
        { label: 'About' },
        { label: 'Acerca' },
        translate,
        'refresh',
      ),
    ).toEqual({ changed: true, value: { label: '[About]' } })
  })
})
