import { lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { tr } from '../../translations/labels'

export const Banner: Block = {
  slug: 'banner',
  fields: [
    {
      name: 'style',
      type: 'select',
      defaultValue: 'info',
      options: [
        { label: tr('content:blocks.bannerInfo'), value: 'info' },
        { label: tr('content:blocks.bannerWarning'), value: 'warning' },
        { label: tr('content:blocks.bannerError'), value: 'error' },
        { label: tr('content:blocks.bannerSuccess'), value: 'success' },
      ],
      required: true,
    },
    {
      name: 'content',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [...rootFeatures],
      }),
      label: false,
      // Inside a localized document the whole banner is that locale's; the
      // flag says its text is prose to translate, not a code to keep.
      localized: true,
      required: true,
    },
  ],
  interfaceName: 'BannerBlock',
  // Written in Markdown as `<banner style="info">…</banner>`, the text inside
  // read as Markdown in turn.
  jsx: {
    export: ({ fields, lexicalToMarkdown }) => ({
      children: lexicalToMarkdown({ editorState: fields.content }),
      props: { style: fields.style },
    }),
    import: ({ children, markdownToLexical, props }) => ({
      content: markdownToLexical({ markdown: children }),
      style: props.style,
    }),
  },
}
