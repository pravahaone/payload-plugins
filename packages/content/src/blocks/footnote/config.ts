import { lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { FOOTNOTE_BLOCK } from '@pravahaone/shared'

import { tr } from '../../translations/labels'

/** The app's own editor features a note keeps, by Payload's keys. */
const NOTE_FEATURES = new Set([
  'bold',
  'italic',
  'link',
  'paragraph',
  'textState',
  'toolbarFixed',
  'toolbarInline',
])

/**
 * The footnote, an inline block for a rich-text editor of the app's own:
 * `BlocksFeature({ inlineBlocks: [footnoteBlock] })`. The note is kept where
 * it is cited, so neither is ever without the other, and its number is
 * counted when the text is rendered, with `numberFootnotes`. One left empty
 * is saved and published, and never shown. The note takes bold, italic and
 * links, as far as the app's default editor has them.
 */
export const footnoteBlock: Block = {
  slug: FOOTNOTE_BLOCK,
  admin: {
    components: { Block: '@pravahaone/payload-content/client#FootnoteMark' },
  },
  fields: [
    {
      name: 'note',
      type: 'richText',
      // The translate plugin sends what is marked so, the note's words too.
      localized: true,
      admin: { description: tr('content:footnote.noteDescription') },
      editor: lexicalEditor({
        features: ({ rootFeatures }) =>
          rootFeatures.filter(({ key }) => NOTE_FEATURES.has(key)),
      }),
      label: tr('content:footnote.note'),
    },
  ],
  interfaceName: 'FootnoteBlock',
  // Written in Markdown as `<footnote>…</footnote>`, on one line, which is
  // all that Payload reads back.
  jsx: {
    export: ({ fields, lexicalToMarkdown }) => ({
      children: lexicalToMarkdown({ editorState: fields.note }).replace(
        /\s*\n\s*/g,
        ' ',
      ),
    }),
    import: ({ children, markdownToLexical }) => ({
      note: markdownToLexical({ markdown: children }),
    }),
  },
  labels: {
    plural: tr('content:footnote.plural'),
    singular: tr('content:footnote.singular'),
  },
}
