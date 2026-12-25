import { describe, expect, it } from 'vitest'

import {
  convertMarkdownToLexical,
  editorConfigFactory,
  lexicalEditor,
  BlocksFeature,
  convertLexicalToMarkdown,
  type LexicalRichTextAdapter,
} from '@payloadcms/richtext-lexical'
import { buildConfig, type ArrayField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { footnoteBlock } from '../src'
import { extractPlainText } from '../src/lib'
import { contentBlocks } from '../src/plugin'
import { CONTENT_SLUGS } from '../src/slugs'

describe('the footnote block', () => {
  it('has a note that may be empty and that is translated', () => {
    const [note] = footnoteBlock.fields
    expect(note).toMatchObject({ localized: true, name: 'note' })
    expect(note).not.toHaveProperty('required')
  })

  it('is read from Markdown and written back, with its emphasis and links', async () => {
    const config = await buildConfig({
      db: { init: () => ({}) } as never,
      editor: lexicalEditor(),
      secret: 'test',
      telemetry: false,
    })
    const editorConfig = editorConfigFactory.fromFeatures({
      config,
      features: ({ rootFeatures }) => [
        ...rootFeatures,
        BlocksFeature({ inlineBlocks: [footnoteBlock] }),
      ],
    })
    const markdown =
      'A claim<footnote>See *A Title*, [online](https://example.org/a).</footnote> goes on.'
    const data = convertMarkdownToLexical({ editorConfig, markdown })
    expect(data.root.children[0]).toMatchObject({
      children: [
        { text: 'A claim', type: 'text' },
        {
          fields: {
            blockType: 'footnote',
            note: {
              root: {
                children: [
                  {
                    children: [
                      { text: 'See ' },
                      { format: 2, text: 'A Title' },
                      { text: ', ' },
                      {
                        fields: { url: 'https://example.org/a' },
                        type: 'link',
                      },
                      { text: '.' },
                    ],
                  },
                ],
              },
            },
          },
          type: 'inlineBlock',
        },
        { text: ' goes on.', type: 'text' },
      ],
    })
    expect(convertLexicalToMarkdown({ data, editorConfig })).toBe(markdown)

    // A tag over several lines is not read back, so a longer note takes one.
    const { note } = (
      data.root.children[0] as unknown as {
        children: { fields: { note: { root: { children: object[] } } } }[]
      }
    ).children[1]!.fields
    note.root.children.push(note.root.children[0]!)
    const longer = convertLexicalToMarkdown({ data, editorConfig })
    expect(longer).not.toContain('\n')
    expect(
      convertLexicalToMarkdown({
        data: convertMarkdownToLexical({ editorConfig, markdown: longer }),
        editorConfig,
      }),
    ).toBe(longer)
  })

  it('is offered in a page’s text only where footnotes are on', async () => {
    const getInlineBlocks = async (footnotes?: boolean) => {
      const { block } = contentBlocks(CONTENT_SLUGS, footnotes).find(
        (entry) => entry.block.slug === 'content',
      )!
      const config = await buildConfig({
        blocks: [block],
        collections: [
          { slug: 'pages', fields: [] },
          { slug: 'posts', fields: [] },
        ],
        db: { init: () => ({}) } as never,
        editor: lexicalEditor(),
        secret: 'test',
        telemetry: false,
      })
      const columns = config.blocks![0]!.fields.find(
        (field) => fieldAffectsData(field) && field.name === 'columns',
      ) as ArrayField
      const { editor } = columns.fields.find(
        (field) => fieldAffectsData(field) && field.name === 'richText',
      ) as { editor: LexicalRichTextAdapter }
      const props = editor.editorConfig.resolvedFeatureMap.get('blocks')
        ?.sanitizedServerFeatureProps as
        | undefined
        | { inlineBlocks?: { slug: string }[] }
      return props?.inlineBlocks?.map(({ slug }) => slug) ?? []
    }
    expect(await getInlineBlocks()).toEqual([])
    expect(await getInlineBlocks(true)).toEqual(['footnote'])
  })
})

describe('the search index', () => {
  it('keeps the sentence whole and has the note’s words after it', () => {
    const text = (value: string) => ({ text: value, type: 'text' })
    const root = (...children: object[]) => ({
      root: { children: [{ children, type: 'paragraph' }], type: 'root' },
    })
    expect(
      extractPlainText({
        content: root(
          text('The claim'),
          {
            fields: { blockType: 'footnote', note: root(text('A source.')) },
            type: 'inlineBlock',
          },
          text(' goes on.'),
        ),
      }),
    ).toBe('The claim goes on. A source.')
  })
})
