// What the content module reads of its dev config's generated types, for
// `tools/scripts/fallback-types.mjs` to derive `src/types.fallback.ts` from: the documents and the form's field kinds, the
// blocks of the page, post and panel sets, the two globals.

/** The documents the module reads, and the field kinds of a form, in the order the file lists them. */
const DOCUMENTS = [
  'Media',
  'Album',
  'AlbumPhoto',
  'Tag',
  'Biography',
  'Place',
  'Facility',
  'TimelineEntry',
  'Quote',
  'LegalDocument',
  'Glossary',
  'Form',
  'Checkbox',
  'Country',
  'Email',
  'Message',
  'Number',
  'Select',
  'State',
  'Text',
  'Textarea',
]
/** The blocks of the page, post and panel sets, by the interface name Payload gives the page-set one. */
const BLOCKS = [
  'CallToActionBlock',
  'ContentBlock',
  'MediaBlock',
  'QuoteBlock',
  'PersonFactsBlock',
  'GalleryBlock',
  'VideoEmbedBlock',
  'DocumentsBlock',
  'FormBlock',
  'ListingBlock',
  'BannerBlock',
  'CodeBlock',
  'NavPromoBlock',
]
const TAIL = ['Page', 'Post', 'Header', 'Footer']
/** The blocks of the post set, as a post's content carries them. */
const POST_BLOCKS = [
  'BannerBlock',
  'CodeBlock',
  'DocumentsBlock',
  'GalleryBlock',
  'MediaBlock',
  'QuoteBlock',
  'VideoEmbedBlock',
]
/** Blocks a rich-text editor also carries, generated with `id: string` first: folded into the layout form. */
const RICH_TEXT_ONLY = { BannerBlock: 'banner', CodeBlock: 'code' }

const config = {
  order: [...DOCUMENTS, ...BLOCKS, ...TAIL],
  related:
    'Media|Album|AlbumPhoto|Page|Post|Tag|Form|Biography|Place|Facility|TimelineEntry|Quote|LegalDocument|Glossary|User',
  fold: [
    'MediaBlock',
    'QuoteBlock',
    'GalleryBlock',
    'VideoEmbedBlock',
    'DocumentsBlock',
    'BannerBlock',
    'CodeBlock',
  ],
  header: `/*
 * The content module's documents where the site has generated no types:
 * the fallbacks \`ResolveDocument\`/\`ResolveGlobal\` (\`./types.ts\`)
 * stand in with. They are the
 * module's own shape (what \`pnpm generate:types\` writes for the dev
 * config), with ids widened to \`number | string\`, since a site chooses
 * its id type, and without a site's additions (its blocks in a
 * layout, its fields on a collection), which only its generated types
 * know. A field the module's own code reads that is missing here fails
 * \`check:types:untyped\`, so this file is kept to what is read; a field
 * nothing reads may stay. Derived by \`tools/scripts/fallback-types.mjs\`
 * from \`scripts/fallback-types.config.mjs\`, never edited by hand;
 * \`check:types:fallback\` says when it is stale.
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type {
  DefaultNodeTypes,
  SerializedBlockNode,
  TypedEditorState,
} from '@payloadcms/richtext-lexical'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import type { JsonObject, TypeWithID } from 'payload'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

/** A rich-text field's value, whatever nodes its editor allows. */
export type RichText = SerializedEditorState

/** A post's body: the default nodes and the blocks of the \`post\` set. */
export type PostContent = TypedEditorState<
  | DefaultNodeTypes
  | SerializedBlockNode<
${POST_BLOCKS.map((name) => `      | ${name}Untyped`).join('\n')}
    >
>

`,
  transform: (name, text) => {
    let out = text
    if (name in RICH_TEXT_ONLY) {
      const slug = RICH_TEXT_ONLY[name]
      out = out
        .replace(`  id: string;\n  blockType: '${slug}';\n`, '')
        .replace(
          '  blockName?: string | null;\n}',
          `  id?: string | null;\n  blockName?: string | null;\n  blockType: '${slug}';\n}`,
        )
    }
    if (name === 'Post')
      out = out.replace(
        /content: LexicalRichText<LexicalNodes_\w+>;/,
        'content: PostContent;',
      )
    return out
  },
  // The site's auth collection: the module reads nothing of it beyond an
  // id, whether a relationship or an authorship stamp points at it.
  finish: (body) =>
    body
      .replace(
        /\bnumber \| string \| User\b/g,
        'number | string | UntypedDocument',
      )
      .replace(
        /\(number \| string \| null\) \| User\b/g,
        '(number | string | null) | UntypedDocument',
      ),
}

export default config
