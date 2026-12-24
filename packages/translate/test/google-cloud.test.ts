import { beforeEach, describe, expect, it, vi } from 'vitest'

type Request = {
  contents: string[]
  mimeType: string
  sourceLanguageCode: string
  targetLanguageCode: string
}

const requests: Request[] = []
let answer: (text: string, request: Request) => string | undefined

vi.mock('@google-cloud/translate', () => ({
  TranslationServiceClient: class {
    async translateText(request: Request) {
      requests.push(request)
      return [
        {
          translations: request.contents.map((text) => ({
            translatedText: answer(text, request),
          })),
        },
      ]
    }
  },
}))

const { googleCloudTranslate } = await import('../src/provider/google-cloud')

const provider = googleCloudTranslate({ projectId: 'pravaha-test' })

beforeEach(() => {
  requests.length = 0
  answer = (text) => text.toUpperCase()
})

describe('the Cloud Translation adapter', () => {
  it('sends a batch in one request per MIME type and gives it back in order', async () => {
    const out = await provider.translate(
      ['Open day', '⟦0⟧Come ⟦1⟧early', 'Home'],
      'en',
      'fr',
    )
    expect(
      requests.map(({ contents, mimeType }) => [mimeType, contents]),
    ).toEqual([
      ['text/plain', ['Open day', 'Home']],
      [
        'text/html',
        [
          '<span translate="no">⟦0⟧</span>Come <span translate="no">⟦1⟧</span>early',
        ],
      ],
    ])
    expect(requests[0]).toMatchObject({
      sourceLanguageCode: 'en',
      targetLanguageCode: 'fr',
    })
    // HTML's tags are any case; the markers come back unwrapped.
    expect(out).toEqual(['OPEN DAY', '⟦0⟧COME ⟦1⟧EARLY', 'HOME'])
  })

  it('escapes what a marked text says, and decodes what comes back', async () => {
    answer = (text) => text.replace('chips', 'frites')
    const [out] = await provider.translate(
      ['⟦0⟧Fish & chips ⟦1⟧<b>'],
      'en',
      'fr',
    )
    expect(requests[0]!.contents).toEqual([
      '<span translate="no">⟦0⟧</span>Fish &amp; chips <span translate="no">⟦1⟧</span>&lt;b&gt;',
    ])
    expect(out).toBe('⟦0⟧Fish & frites ⟦1⟧<b>')
  })

  it('sends two markers with nothing between them, the place of a word kept as written, and gives both back', async () => {
    // The service may put a space of its own between the two spans.
    answer = (text) =>
      text.replace('</span><span', '</span> <span').replace('to all', 'à tous')
    const [out] = await provider.translate(
      ['⟦0⟧She said ⟦1⟧⟦2⟧ to all'],
      'en',
      'fr',
    )
    expect(requests[0]!.contents).toEqual([
      '<span translate="no">⟦0⟧</span>She said <span translate="no">⟦1⟧</span><span translate="no">⟦2⟧</span> to all',
    ])
    expect(out).toBe('⟦0⟧She said ⟦1⟧ ⟦2⟧ à tous')
  })

  it('keeps a request under the API’s limits: 1024 texts and 30,000 code points', async () => {
    answer = (text) => text
    await provider.translate(
      Array.from({ length: 1030 }, (_, index) => `t${index}`),
      'en',
      'fr',
    )
    expect(requests.map(({ contents }) => contents.length)).toEqual([1024, 6])

    requests.length = 0
    const long = 'x'.repeat(20_000)
    await provider.translate([long, long, 'short', long], 'en', 'fr')
    expect(requests.map(({ contents }) => contents.length)).toEqual([1, 2, 1])
  })

  it('gives a text back as it went when the API returns nothing for it', async () => {
    answer = (text) => (text === 'Home' ? undefined : text.toUpperCase())
    expect(await provider.translate(['Home', 'Away'], 'en', 'fr')).toEqual([
      'Home',
      'AWAY',
    ])
  })
})
