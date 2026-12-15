import { describe, expect, it } from 'vitest'

import { translateBatched } from '../src/batch'
import { resolveField } from '../src/resolve-field'

describe('a locale’s texts, asked of the provider at once', () => {
  const schema = {
    kind: 'group' as const,
    fields: {
      body: { kind: 'richText' as const },
      subtitle: { kind: 'text' as const },
      title: { kind: 'text' as const },
    },
  }
  const source = {
    body: {
      root: {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: 'Come ' },
              { type: 'text', format: 1, text: 'early' },
            ],
          },
          { type: 'paragraph', children: [{ type: 'text', text: 'Home' }] },
        ],
      },
    },
    subtitle: 'Home',
    title: 'Open day',
  }
  const walk = (translate: (text: string) => Promise<string>) =>
    resolveField(schema, source, undefined, translate)

  it('asks once for every text a document needs, each text once', async () => {
    const requests: string[][] = []
    const result = await translateBatched(walk, async (texts) => {
      requests.push(texts)
      return texts.map((text) => text.toUpperCase())
    })
    expect(requests).toEqual([['⟦0⟧Come ⟦1⟧early', 'Home', 'Open day']])
    expect(result.value).toMatchObject({ subtitle: 'HOME', title: 'OPEN DAY' })
    expect(JSON.stringify(result.value)).toContain('"text":"COME "')
    expect(JSON.stringify(result.value)).toContain('"text":"EARLY"')
  })

  it('asks a second time only for the pieces of a run whose markers were lost', async () => {
    const requests: string[][] = []
    const result = await translateBatched(walk, async (texts) => {
      requests.push(texts)
      return texts.map((text) =>
        text.includes('⟦') ? 'Venez tôt' : `[${text}]`,
      )
    })
    expect(requests).toEqual([
      ['⟦0⟧Come ⟦1⟧early', 'Home', 'Open day'],
      ['Come', 'early'],
    ])
    expect(JSON.stringify(result.value)).toContain('"text":"[Come] "')
  })

  it('asks nothing of the provider when there is nothing to translate', async () => {
    let asked = false
    await translateBatched(
      (translate) => resolveField(schema, {}, undefined, translate),
      async (texts) => {
        asked = true
        return texts
      },
    )
    expect(asked).toBe(false)
  })

  it('fails the job when the provider answers for fewer texts than it was asked', async () => {
    await expect(
      translateBatched(walk, async (texts) => texts.slice(1)),
    ).rejects.toThrow(/returned 2 translation\(s\) for 3 text\(s\)/)
  })
})
