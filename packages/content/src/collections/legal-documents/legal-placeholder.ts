import type { Block } from 'payload'

import { tr } from '../../translations/labels'

/** The block's slug, as the stored nodes and the Markdown name it. */
export const LEGAL_PLACEHOLDER_BLOCK = 'legalPlaceholder'

/**
 * The legal placeholder block, which marks a legal document as a starting
 * text, with a note in the text's own language saying what is left to do.
 * A document holding one cannot be published: whoever keeps the legal text
 * removes it once they have made the text their organization's.
 */
export const legalPlaceholderBlock: Block = {
  slug: LEGAL_PLACEHOLDER_BLOCK,
  fields: [
    {
      name: 'note',
      type: 'textarea',
      admin: { description: tr('content:legal.placeholderNoteDescription') },
    },
  ],
  interfaceName: 'LegalPlaceholderBlock',
  labels: {
    plural: tr('content:legal.placeholderLabels'),
    singular: tr('content:legal.placeholderLabel'),
  },
  // Written in Markdown as `<legalPlaceholder note="…"/>`.
  jsx: {
    export: ({ fields }) => ({
      props: fields.note ? { note: fields.note } : {},
    }),
    import: ({ props }) => ({
      note: typeof props.note === 'string' ? props.note : '',
    }),
  },
}
