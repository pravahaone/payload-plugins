import {
  IS_BOLD,
  IS_CODE,
  IS_HIGHLIGHT,
  IS_ITALIC,
  IS_STRIKETHROUGH,
  IS_SUBSCRIPT,
  IS_SUPERSCRIPT,
  IS_UNDERLINE,
} from '@payloadcms/richtext-lexical/lexical'

const text = (text: string, format = 0) => ({ format, text, type: 'text' })

/**
 * An issue body with one of every node the editor writes, as Lexical
 * stores it. The preview renders it; the tests read it back. Kept as data
 * rather than authored in the editor so a change to the renderer is checked
 * against every node type at once.
 */
export const SAMPLE_ISSUE = {
  root: {
    children: [
      {
        children: [text('From the Organization, this month')],
        tag: 'h2',
        type: 'heading',
      },
      {
        children: [
          text('A paragraph with '),
          text('bold', IS_BOLD),
          text(', '),
          text('italic', IS_ITALIC),
          text(', '),
          text('underlined', IS_UNDERLINE),
          text(', '),
          text('struck', IS_STRIKETHROUGH),
          text(', '),
          text('code', IS_CODE),
          text(', '),
          text('marked', IS_HIGHLIGHT),
          text(', H'),
          text('2', IS_SUBSCRIPT),
          text('O and x'),
          text('2', IS_SUPERSCRIPT),
          text(', and a name with diacritics: Mṛṇāl Jośī.'),
        ],
        type: 'paragraph',
      },
      {
        children: [
          text('A link to '),
          {
            children: [text('the Organization')],
            fields: { linkType: 'custom', url: 'https://example.org/about' },
            type: 'link',
          },
          text(', one to '),
          {
            children: [text('a page')],
            fields: {
              doc: { relationTo: 'pages', value: { slug: 'events' } },
              linkType: 'internal',
            },
            type: 'link',
          },
          text(', one to '),
          {
            children: [text('a post')],
            fields: {
              doc: { relationTo: 'posts', value: { slug: 'summer-fair' } },
              linkType: 'internal',
            },
            type: 'link',
          },
          text(', and a path: '),
          {
            children: [text('/en/donate')],
            fields: { linkType: 'custom', url: '/en/donate' },
            type: 'link',
          },
          text('.'),
        ],
        type: 'paragraph',
      },
      { children: [], type: 'paragraph' },
      {
        children: [
          text('A centered line'),
          { type: 'linebreak' },
          text('after a break'),
        ],
        format: 'center',
        type: 'paragraph',
      },
      {
        children: [
          { children: [text('First')], type: 'listitem' },
          {
            children: [
              text('Second, with a sublist'),
              {
                children: [
                  { children: [text('Nested one')], type: 'listitem' },
                  { children: [text('Nested two')], type: 'listitem' },
                ],
                listType: 'bullet',
                tag: 'ul',
                type: 'list',
              },
            ],
            type: 'listitem',
          },
          { children: [text('Third')], type: 'listitem' },
        ],
        listType: 'bullet',
        tag: 'ul',
        type: 'list',
      },
      {
        children: [
          { children: [text('Step one')], type: 'listitem' },
          { children: [text('Step two')], type: 'listitem' },
        ],
        listType: 'number',
        tag: 'ol',
        type: 'list',
      },
      {
        children: [
          { checked: true, children: [text('Done')], type: 'listitem' },
          { checked: false, children: [text('Not yet')], type: 'listitem' },
        ],
        listType: 'check',
        tag: 'ul',
        type: 'list',
      },
      {
        children: [text('A quotation, set off from the body.')],
        type: 'quote',
      },
      { type: 'horizontalrule' },
      {
        fields: { alt: 'The hall at dusk' },
        relationTo: 'media',
        type: 'upload',
        value: {
          alt: 'Fallback alt',
          filename: 'hall.jpg',
          height: 1200,
          mimeType: 'image/jpeg',
          variants: {
            large: {
              height: 900,
              url: '/api/media/file/hall-1400x900.jpg',
              width: 1400,
            },
            small: {
              height: 300,
              url: '/api/media/file/hall-400x300.jpg',
              width: 400,
            },
          },
          url: '/api/media/file/hall.jpg',
          width: 1600,
        },
      },
      {
        fields: { alt: 'Only a name' },
        relationTo: 'media',
        type: 'upload',
        value: {
          filename: 'minutes.pdf',
          mimeType: 'application/pdf',
          url: '/api/media/file/minutes.pdf',
        },
      },
      {
        children: [text('A fourth-level heading')],
        tag: 'h4',
        type: 'heading',
      },
      {
        children: [
          {
            children: [
              { children: [text('Cell one')], type: 'tablecell' },
              { children: [text('Cell two')], type: 'tablecell' },
            ],
            type: 'tablerow',
          },
        ],
        type: 'table',
      },
      {
        fields: { blockType: 'banner', content: 'A block the site renders' },
        type: 'block',
      },
      {
        children: [text('A line in Devanagari: '), text('आपका स्वागत है')],
        type: 'paragraph',
      },
    ],
    type: 'root',
  },
}
