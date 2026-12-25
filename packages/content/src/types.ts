/**
 * The plugin's document types, resolved through Payload's `GeneratedTypes`
 * augmentation (shared's `ResolveDocument` and `ResolveGlobal`): the app's
 * generated types where it has them, `dev/payload-types.ts` inside this
 * package, else the fallbacks in `types.fallback.ts`. The block and hero
 * types are read off whichever applies.
 *
 * @packageDocumentation
 */
import type { FormSubmission } from '@payloadcms/plugin-form-builder/types'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { TypeWithID } from 'payload'

import type { ResolveDocument, ResolveGlobal } from '@pravahaone/shared/payload'

import type {
  AlbumPhotoUntyped,
  AlbumUntyped,
  BiographyUntyped,
  FacilityUntyped,
  FooterUntyped,
  FormUntyped,
  GlossaryUntyped,
  HeaderUntyped,
  LegalDocumentUntyped,
  MediaUntyped,
  PageUntyped,
  PlaceUntyped,
  PostUntyped,
  QuoteUntyped,
  TimelineEntryUntyped,
  TagUntyped,
} from './types.fallback'

export type Page = ResolveDocument<'pages', PageUntyped>
export type Post = ResolveDocument<'posts', PostUntyped>
/** A tag posts are filed under. */
export type Tag = ResolveDocument<'tags', TagUntyped>
export type LegalDocument = ResolveDocument<
  'legal-documents',
  LegalDocumentUntyped
>
/** The app's upload collection, as the plugin reads it. */
export type Media = ResolveDocument<'media', MediaUntyped>
/** A form the form builder holds. */
export type Form = ResolveDocument<'forms', FormUntyped>
/** A person's biography. */
export type Biography = ResolveDocument<'biographies', BiographyUntyped>
/** A place, an editorial record. */
export type Place = ResolveDocument<'places', PlaceUntyped>
/** A facility of a place, an editorial record. */
export type Facility = ResolveDocument<'facilities', FacilityUntyped>
/** A quote: a saying checked against its source, with any original. */
export type Quote = ResolveDocument<'quotes', QuoteUntyped>
/** A timeline entry: a dated moment, naming people and a place. */
export type TimelineEntry = ResolveDocument<
  'timeline-entries',
  TimelineEntryUntyped
>
/** A glossary entry: a term, its meaning and the language they are read in. */
export type GlossaryEntry = ResolveDocument<'glossary', GlossaryUntyped>
/** An album: a published set of photos under one `access` value. */
export type Album = ResolveDocument<'albums', AlbumUntyped>
/** One photo of an album, a private upload. */
export type AlbumPhoto = ResolveDocument<'album-photos', AlbumPhotoUntyped>
/** A form's submission, with the language it was sent in. */
export type Submission = TypeWithID &
  Omit<FormSubmission, 'form'> & {
    form: Form | number | string
    locale?: null | string
  }

export type Header = ResolveGlobal<'header', HeaderUntyped>
export type Footer = ResolveGlobal<'footer', FooterUntyped>

/**
 * The blocks a header panel's widget slot may hold: the promo card, a
 * listing, and any block a plugin registers.
 */
export type NavWidgetBlock = NonNullable<
  NonNullable<NonNullable<Header['navItems']>[number]['panel']>['widget']
>[number]

/** The promotional block a header panel can carry. */
export type NavPromoBlock = Extract<NavWidgetBlock, { blockType: 'navPromo' }>

/** A block of a page layout, picked by its `blockType`. */
export type PageBlock<TType extends Page['layout'][number]['blockType']> =
  Extract<Page['layout'][number], { blockType: TType }>

export type CallToActionBlock = PageBlock<'cta'>
export type ContentBlock = PageBlock<'content'>
/** The form block on a page. */
export type FormBlock = PageBlock<'formBlock'>
export type ListingBlock = PageBlock<'listing'>
export type QuoteBlock = PageBlock<'quote'>
export type PersonFactsBlock = PageBlock<'personFacts'>
export type GalleryBlock = PageBlock<'gallery'>
export type DocumentsBlock = PageBlock<'documents'>
export type VideoEmbedBlock = PageBlock<'videoEmbed'>
export type MediaBlock = PageBlock<'mediaBlock'>

/** A block usable inside rich text, picked by its `blockType`. */
type RichTextBlockNode = Extract<
  NonNullable<Post['content']>['root']['children'][number],
  { type: 'block' }
>
/** One of the rich-text blocks, by its type. */
export type RichTextBlock<
  TType extends RichTextBlockNode['fields']['blockType'],
> = Extract<RichTextBlockNode['fields'], { blockType: TType }>

export type BannerBlock = RichTextBlock<'banner'>
/** A feature tag in a legal document's text (`legalFeature`). */
export type LegalFeatureBlock = {
  blockType: 'legalFeature'
  feature: string
  id?: string
}
/** A starting text's placeholder in a legal document (`legalPlaceholder`). */
export type LegalPlaceholderBlock = {
  blockType: 'legalPlaceholder'
  id?: string
  note?: null | string
}
/** A value a legal document states inline, by name (`legalValue`). */
export type LegalValueBlock = {
  blockType: 'legalValue'
  id?: string
  name: string
  value?: null | string
}
/** A footnote in rich text (`footnote`). */
export type FootnoteBlock = {
  blockType: 'footnote'
  id?: string
  note?: null | SerializedEditorState
}
/** A code block in rich text. */
export type CodeBlock = RichTextBlock<'code'>
