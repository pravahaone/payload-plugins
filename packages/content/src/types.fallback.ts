/*
 * The content module's documents where the site has generated no types:
 * the fallbacks `ResolveDocument`/`ResolveGlobal` (`./types.ts`)
 * stand in with. They are the
 * module's own shape (what `pnpm generate:types` writes for the dev
 * config), with ids widened to `number | string`, since a site chooses
 * its id type, and without a site's additions (its blocks in a
 * layout, its fields on a collection), which only its generated types
 * know. A field the module's own code reads that is missing here fails
 * `check:types:untyped`, so this file is kept to what is read; a field
 * nothing reads may stay. Derived by `tools/scripts/fallback-types.mjs`
 * from `scripts/fallback-types.config.mjs`, never edited by hand;
 * `check:types:fallback` says when it is stale.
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

/** A post's body: the default nodes and the blocks of the `post` set. */
export type PostContent = TypedEditorState<
  | DefaultNodeTypes
  | SerializedBlockNode<
      | BannerBlockUntyped
      | CodeBlockUntyped
      | DocumentsBlockUntyped
      | GalleryBlockUntyped
      | MediaBlockUntyped
      | QuoteBlockUntyped
      | VideoEmbedBlockUntyped
    >
>

export interface MediaUntyped {
  id: number | string
  alt?: string | null
  caption?: RichText | null
  blurDataURL?: string | null
  luminance?:
    | {
        [k: string]: unknown
      }
    | unknown[]
    | string
    | number
    | boolean
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  url?: string | null
  thumbnailURL?: string | null
  filename?: string | null
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  _stored?: boolean | null
  _transforms?: Record<string, unknown> | null
  original?: {
    filename?: string | null
    url?: string | null
    mimeType?: string | null
    filesize?: number | null
    width?: number | null
    height?: number | null
    prefix?: string | null
    _objectKey?: string | null
    _stored?: boolean | null
  }
  focalX?: number | null
  focalY?: number | null
  variants?: {
    thumbnail?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    square?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    small?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    medium?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    large?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    xlarge?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    og?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
  }
}
export interface AlbumUntyped {
  id: number | string
  title: string
  description?: string | null
  photos?: {
    docs?: (number | string | AlbumPhotoUntyped)[]
    hasNextPage?: boolean
    totalDocs?: number
  }
  access: string
  confirmConsent?: boolean | null
  consent?: {
    by?: (number | string | null) | UntypedDocument
    at?: string | null
    wording?: string | null
  }
  cover?: (number | string | null) | AlbumPhotoUntyped
  date?: string | null
  tags?: (number | string | TagUntyped)[] | null
  slug: string
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface AlbumPhotoUntyped {
  id: number | string
  '_album-photos_photos_order'?: string | null
  album: number | string | AlbumUntyped
  caption?: string | null
  tags?: (number | string | TagUntyped)[] | null
  people?: ('none' | 'adults' | 'minors') | null
  review: {
    status: 'pending' | 'approved' | 'withheld'
    note?: string | null
    by?: (number | string | null) | UntypedDocument
    at?: string | null
    consentWording?: string | null
  }
  confirmConsent?: boolean | null
  access: string
  albumAccess?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  alt?: string | null
  updatedAt: string
  createdAt: string
  url?: string | null
  thumbnailURL?: string | null
  filename?: string | null
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  _stored?: boolean | null
  _transforms?: Record<string, unknown> | null
  original?: {
    filename?: string | null
    url?: string | null
    mimeType?: string | null
    filesize?: number | null
    width?: number | null
    height?: number | null
    prefix?: string | null
    _objectKey?: string | null
    _stored?: boolean | null
  }
  focalX?: number | null
  focalY?: number | null
  variants?: {
    thumbnail?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    square?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    small?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    medium?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    large?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
    xlarge?: {
      url?: string | null
      width?: number | null
      height?: number | null
      mimeType?: string | null
      filesize?: number | null
      filename?: string | null
      prefix?: string | null
      _objectKey?: string | null
      _stored?: boolean | null
    }
  }
}
export interface TagUntyped {
  id: number | string
  parent?: (number | string | null) | TagUntyped
  title: string
  slug: string
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface BiographyUntyped {
  id: number | string
  name: string
  slug: string
  portrait?: (number | string | null) | MediaUntyped
  role?: string | null
  biography?: string | null
  earlierName?: string | null
  nameInScript?: string | null
  nameLanguage?: ('bn' | 'hi') | null
  born?: {
    date?: string | null
    precision?: ('day' | 'month' | 'year') | null
    circa?: boolean | null
    month?: number | null
  }
  died?: {
    date?: string | null
    precision?: ('day' | 'month' | 'year') | null
    circa?: boolean | null
    month?: number | null
  }
  tenure?: string | null
  link?: {
    type?: ('none' | 'page' | 'url') | null
    page?: (number | string | null) | PageUntyped
    url?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface PlaceUntyped {
  id: number | string
  parent?: (number | string | null) | PlaceUntyped
  name: string
  slug: string
  picture?: (number | string | null) | MediaUntyped
  description?: string | null
  kind?: ('building' | 'campus' | 'town' | 'city') | null
  address?: string | null
  coordinates?: {
    latitude?: number | null
    longitude?: number | null
  }
  link?: {
    type?: ('none' | 'page' | 'url') | null
    page?: (number | string | null) | PageUntyped
    url?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface FacilityUntyped {
  id: number | string
  parent?: (number | string | null) | FacilityUntyped
  name: string
  slug: string
  picture?: (number | string | null) | MediaUntyped
  description?: string | null
  kind?: ('hall' | 'building' | 'room' | 'shop') | null
  coordinates?: {
    latitude?: number | null
    longitude?: number | null
  }
  hours?:
    | {
        days: (
          | 'Monday'
          | 'Tuesday'
          | 'Wednesday'
          | 'Thursday'
          | 'Friday'
          | 'Saturday'
          | 'Sunday'
        )[]
        opens?: string | null
        closes?: string | null
        note?: string | null
        id?: string | null
      }[]
    | null
  link?: {
    type?: ('none' | 'page' | 'url') | null
    page?: (number | string | null) | PageUntyped
    url?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface TimelineEntryUntyped {
  id: number | string
  title: string
  when: {
    date: string
    precision?: ('day' | 'month' | 'year') | null
    circa?: boolean | null
    end?: string | null
    month?: number | null
  }
  summary?: string | null
  picture?: (number | string | null) | MediaUntyped
  biographies?: (number | string | BiographyUntyped)[] | null
  place?: (number | string | null) | PlaceUntyped
  link?: {
    type?: ('none' | 'page' | 'url') | null
    page?: (number | string | null) | PageUntyped
    url?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface QuoteUntyped {
  id: number | string
  text: string
  original?: string | null
  originalLanguage?: ('bn' | 'hi') | null
  transliteration?: string | null
  speaker?: (number | string | null) | BiographyUntyped
  translator?: string | null
  work?: string | null
  reference?: string | null
  cite?: string | null
  checked?: {
    against?: string | null
    by?: string | null
    on?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface LegalDocumentUntyped {
  id: number | string
  title: string
  type: 'terms' | 'privacy' | 'cookies' | 'other'
  slug: string
  version: string
  effectiveDate: string
  body: RichText
  meta?: {
    title?: string | null
    description?: string | null
  }
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface GlossaryUntyped {
  id: number | string
  term: string
  expansion?: string | null
  meaning: string
  page?:
    | ({
        relationTo: 'pages'
        value: number | string | PageUntyped
      } | null)
    | ({
        relationTo: 'posts'
        value: number | string | PostUntyped
      } | null)
  pagePath?: string | null
  slug: string
  language?: string | null
  path?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface FormUntyped {
  id: number | string
  title: string
  fields?:
    | (
        | CheckboxUntyped
        | CountryUntyped
        | EmailUntyped
        | MessageUntyped
        | NumberUntyped
        | SelectUntyped
        | StateUntyped
        | TextUntyped
        | TextareaUntyped
      )[]
    | null
  submitButtonLabel?: string | null
  confirmationType?: ('message' | 'redirect') | null
  confirmationMessage?: RichText
  redirect?: {
    url: string
  }
  emails?:
    | {
        emailTo?: string | null
        cc?: string | null
        bcc?: string | null
        replyTo?: string | null
        emailFrom?: string | null
        subject: string
        message?: RichText | null
        id?: string | null
      }[]
    | null
  routes?:
    | {
        field?: string | null
        equals?: string | null
        to?:
          | {
              email?: string | null
              id?: string | null
            }[]
          | null
        id?: string | null
      }[]
    | null
  doNotRecordSender?: boolean | null
  keepFor?: ('30' | '90' | '180' | '365' | '730' | 'forever') | null
  suggestPages?: boolean | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
}
export interface CheckboxUntyped {
  name: string
  label?: string | null
  width?: number | null
  required?: boolean | null
  defaultValue?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'checkbox'
}
export interface CountryUntyped {
  name: string
  label?: string | null
  width?: number | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'country'
}
export interface EmailUntyped {
  name: string
  label?: string | null
  width?: number | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'email'
}
export interface MessageUntyped {
  message?: RichText | null
  id?: string | null
  blockName?: string | null
  blockType: 'message'
}
export interface NumberUntyped {
  name: string
  label?: string | null
  width?: number | null
  defaultValue?: number | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'number'
}
export interface SelectUntyped {
  name: string
  label?: string | null
  width?: number | null
  defaultValue?: string | null
  placeholder?: string | null
  options?:
    | {
        label: string
        value: string
        answer?: string | null
        answerUrl?: string | null
        answerLinkLabel?: string | null
        id?: string | null
      }[]
    | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'select'
}
export interface StateUntyped {
  name: string
  label?: string | null
  width?: number | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'state'
}
export interface TextUntyped {
  name: string
  label?: string | null
  width?: number | null
  defaultValue?: string | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'text'
}
export interface TextareaUntyped {
  name: string
  label?: string | null
  width?: number | null
  defaultValue?: string | null
  required?: boolean | null
  id?: string | null
  blockName?: string | null
  blockType: 'textarea'
}
export interface CallToActionBlockUntyped {
  richText?: RichText | null
  links?:
    | {
        link: {
          type?: ('reference' | 'custom') | null
          newTab?: boolean | null
          reference?:
            | ({
                relationTo: 'pages'
                value: number | string | PageUntyped
              } | null)
            | ({
                relationTo: 'posts'
                value: number | string | PostUntyped
              } | null)
            | ({
                relationTo: 'albums'
                value: number | string | AlbumUntyped
              } | null)
          url?: string | null
          label: string
          appearance?: ('default' | 'outline') | null
        }
        id?: string | null
      }[]
    | null
  id?: string | null
  blockName?: string | null
  blockType: 'cta'
}
export interface ContentBlockUntyped {
  columns?:
    | {
        size?:
          | (
              | 'oneQuarter'
              | 'oneThird'
              | 'half'
              | 'twoThirds'
              | 'threeQuarters'
              | 'full'
            )
          | null
        richText?: RichText | null
        enableLink?: boolean | null
        link?: {
          type?: ('reference' | 'custom') | null
          newTab?: boolean | null
          reference?:
            | ({
                relationTo: 'pages'
                value: number | string | PageUntyped
              } | null)
            | ({
                relationTo: 'posts'
                value: number | string | PostUntyped
              } | null)
            | ({
                relationTo: 'albums'
                value: number | string | AlbumUntyped
              } | null)
          url?: string | null
          label: string
          appearance?: ('default' | 'outline') | null
        }
        id?: string | null
      }[]
    | null
  id?: string | null
  blockName?: string | null
  blockType: 'content'
}
export interface MediaBlockUntyped {
  media: number | string | MediaUntyped
  id?: string | null
  blockName?: string | null
  blockType: 'mediaBlock'
}
export interface QuoteBlockUntyped {
  quote?: (number | string | null) | QuoteUntyped
  text?: string | null
  source?: (number | string | null) | BiographyUntyped
  attribution?: string | null
  cite?: string | null
  id?: string | null
  blockName?: string | null
  blockType: 'quote'
}
export interface PersonFactsBlockUntyped {
  biography: number | string | BiographyUntyped
  id?: string | null
  blockName?: string | null
  blockType: 'personFacts'
}
export interface GalleryBlockUntyped {
  pictures?:
    | {
        image: number | string | MediaUntyped
        caption?: string | null
        id?: string | null
      }[]
    | null
  columns?: ('2' | '3' | '4') | null
  id?: string | null
  blockName?: string | null
  blockType: 'gallery'
}
export interface VideoEmbedBlockUntyped {
  url: string
  title: string
  poster?: (number | string | null) | MediaUntyped
  id?: string | null
  blockName?: string | null
  blockType: 'videoEmbed'
}
export interface DocumentsBlockUntyped {
  heading?: string | null
  items?:
    | {
        file: number | string | MediaUntyped
        label: string
        date?: string | null
        id?: string | null
      }[]
    | null
  id?: string | null
  blockName?: string | null
  blockType: 'documents'
}
export interface FormBlockUntyped {
  form: number | string | FormUntyped
  enableIntro?: boolean | null
  introContent?: RichText | null
  id?: string | null
  blockName?: string | null
  blockType: 'formBlock'
}
export interface ListingBlockUntyped {
  introContent?: RichText | null
  populateBy?: ('collection' | 'selection' | 'children') | null
  collection?: string | null
  sort?: ('default' | 'newest' | 'oldest' | 'title') | null
  filters?: {
    pages?: {
      parent?: (number | string | null) | PageUntyped
    }
    posts?: {
      kind?: ('article' | 'announcement' | 'report')[] | null
      tags?: (number | string | TagUntyped)[] | null
    }
    places?: {
      kind?: ('building' | 'campus' | 'town' | 'city')[] | null
      parent?: (number | string | null) | PlaceUntyped
    }
    facilities?: {
      kind?: ('hall' | 'building' | 'room' | 'shop')[] | null
      parent?: (number | string | null) | FacilityUntyped
    }
    timelineEntries?: {
      biographies?: (number | string | BiographyUntyped)[] | null
      place?: (number | string | null) | PlaceUntyped
    }
    quotes?: {
      speaker?: (number | string | BiographyUntyped)[] | null
    }
    albums?: {
      tags?: (number | string | TagUntyped)[] | null
    }
    albumPhotos?: {
      tags?: (number | string | TagUntyped)[] | null
      albumTags?: (number | string | TagUntyped)[] | null
      album?: (number | string | null) | AlbumUntyped
    }
  }
  window?: {
    from?: string | null
    until?: string | null
    thisMonth?: boolean | null
  }
  selectedDocs?:
    | (
        | {
            relationTo: 'pages'
            value: number | string | PageUntyped
          }
        | {
            relationTo: 'posts'
            value: number | string | PostUntyped
          }
        | {
            relationTo: 'biographies'
            value: number | string | BiographyUntyped
          }
        | {
            relationTo: 'places'
            value: number | string | PlaceUntyped
          }
        | {
            relationTo: 'facilities'
            value: number | string | FacilityUntyped
          }
        | {
            relationTo: 'timeline-entries'
            value: number | string | TimelineEntryUntyped
          }
        | {
            relationTo: 'quotes'
            value: number | string | QuoteUntyped
          }
        | {
            relationTo: 'albums'
            value: number | string | AlbumUntyped
          }
        | {
            relationTo: 'album-photos'
            value: number | string | AlbumPhotoUntyped
          }
      )[]
    | null
  view: string
  variant?: string | null
  limit?: number | null
  id?: string | null
  blockName?: string | null
  blockType: 'listing'
}
export interface BannerBlockUntyped {
  style: 'info' | 'warning' | 'error' | 'success'
  content: RichText
  id?: string | null
  blockName?: string | null
  blockType: 'banner'
}
export interface CodeBlockUntyped {
  language?: ('typescript' | 'javascript' | 'css') | null
  code: string
  id?: string | null
  blockName?: string | null
  blockType: 'code'
}
export interface NavPromoBlockUntyped {
  eyebrow?: string | null
  heading: string
  body?: string | null
  image?: (number | string | null) | MediaUntyped
  link?: {
    type?: ('reference' | 'custom') | null
    newTab?: boolean | null
    reference?:
      | ({
          relationTo: 'pages'
          value: number | string | PageUntyped
        } | null)
      | ({
          relationTo: 'posts'
          value: number | string | PostUntyped
        } | null)
      | ({
          relationTo: 'albums'
          value: number | string | AlbumUntyped
        } | null)
    url?: string | null
    label?: string | null
  }
  id?: string | null
  blockName?: string | null
  blockType: 'navPromo'
}
export interface PageUntyped {
  id: number | string
  _order?: string | null
  parent?: (number | string | null) | PageUntyped
  title: string
  hero: {
    type: 'none' | 'highImpact' | 'mediumImpact' | 'lowImpact'
    richText?: RichText | null
    links?:
      | {
          link: {
            type?: ('reference' | 'custom') | null
            newTab?: boolean | null
            reference?:
              | ({
                  relationTo: 'pages'
                  value: number | string | PageUntyped
                } | null)
              | ({
                  relationTo: 'posts'
                  value: number | string | PostUntyped
                } | null)
              | ({
                  relationTo: 'albums'
                  value: number | string | AlbumUntyped
                } | null)
            url?: string | null
            label: string
            appearance?: ('default' | 'outline') | null
          }
          id?: string | null
        }[]
      | null
    media?: (number | string | null) | MediaUntyped
    posterImage?: (number | string | null) | MediaUntyped
  }
  layout: (
    | CallToActionBlockUntyped
    | ContentBlockUntyped
    | MediaBlockUntyped
    | QuoteBlockUntyped
    | PersonFactsBlockUntyped
    | GalleryBlockUntyped
    | VideoEmbedBlockUntyped
    | DocumentsBlockUntyped
    | FormBlockUntyped
    | ListingBlockUntyped
  )[]
  meta?: {
    title?: string | null
    image?: (number | string | null) | MediaUntyped
    description?: string | null
  }
  publishedAt?: string | null
  slug?: string | null
  path?: string | null
  note?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
  _h_slugPath?: string | null
  _h_titlePath?: string | null
}
export interface PostUntyped {
  id: number | string
  title: string
  kind: string
  heroImage?: (number | string | null) | MediaUntyped
  content: PostContent
  relatedPosts?: (number | string | PostUntyped)[] | null
  tags?: (number | string | TagUntyped)[] | null
  meta?: {
    title?: string | null
    image?: (number | string | null) | MediaUntyped
    description?: string | null
  }
  publishedAt?: string | null
  authors?: (number | string | UntypedDocument)[] | null
  byline?: (number | string | BiographyUntyped)[] | null
  printedByline?:
    | {
        name: string
        id?: string | null
      }[]
    | null
  slug: string
  path?: string | null
  note?: string | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt: string
  createdAt: string
  _status?: ('draft' | 'published') | null
}
export interface HeaderUntyped {
  id: number | string
  navItems?:
    | {
        label: string
        link?: {
          type?: ('reference' | 'custom') | null
          newTab?: boolean | null
          reference?:
            | ({
                relationTo: 'pages'
                value: number | string | PageUntyped
              } | null)
            | ({
                relationTo: 'posts'
                value: number | string | PostUntyped
              } | null)
            | ({
                relationTo: 'albums'
                value: number | string | AlbumUntyped
              } | null)
          url?: string | null
          label?: string | null
        }
        panel?: {
          layout?: string | null
          heading?: string | null
          intro?: string | null
          groups?:
            | {
                label?: string | null
                items?:
                  | {
                      icon?:
                        | (
                            | 'Accessibility'
                            | 'Award'
                            | 'Baby'
                            | 'Bed'
                            | 'Bell'
                            | 'Book'
                            | 'BookOpen'
                            | 'Bookmark'
                            | 'Building2'
                            | 'Bus'
                            | 'Calendar'
                            | 'CalendarDays'
                            | 'Camera'
                            | 'Car'
                            | 'ClipboardList'
                            | 'Clock'
                            | 'Compass'
                            | 'FileText'
                            | 'Download'
                            | 'Feather'
                            | 'Flag'
                            | 'Flame'
                            | 'Flower2'
                            | 'Gift'
                            | 'Globe'
                            | 'GraduationCap'
                            | 'HandCoins'
                            | 'Handshake'
                            | 'Headphones'
                            | 'Heart'
                            | 'HeartHandshake'
                            | 'CircleHelp'
                            | 'House'
                            | 'Image'
                            | 'Info'
                            | 'Languages'
                            | 'Leaf'
                            | 'Library'
                            | 'Lightbulb'
                            | 'MapPin'
                            | 'Mail'
                            | 'MessageCircle'
                            | 'Mic'
                            | 'Music'
                            | 'Newspaper'
                            | 'Phone'
                            | 'PiggyBank'
                            | 'Play'
                            | 'Presentation'
                            | 'QuoteUntyped'
                            | 'Receipt'
                            | 'Route'
                            | 'Scroll'
                            | 'Search'
                            | 'Shield'
                            | 'ShoppingBag'
                            | 'Soup'
                            | 'Sparkles'
                            | 'Sprout'
                            | 'Star'
                            | 'Store'
                            | 'Sun'
                            | 'Sunrise'
                            | 'Target'
                            | 'Tent'
                            | 'Ticket'
                            | 'TreePine'
                            | 'Users'
                            | 'Utensils'
                            | 'Video'
                            | 'Wallet'
                          )
                        | null
                      iconMedia?: (number | string | null) | MediaUntyped
                      link: {
                        type?: ('reference' | 'custom') | null
                        newTab?: boolean | null
                        reference?:
                          | ({
                              relationTo: 'pages'
                              value: number | string | PageUntyped
                            } | null)
                          | ({
                              relationTo: 'posts'
                              value: number | string | PostUntyped
                            } | null)
                          | ({
                              relationTo: 'albums'
                              value: number | string | AlbumUntyped
                            } | null)
                        url?: string | null
                        label: string
                      }
                      description?: string | null
                      id?: string | null
                    }[]
                  | null
                id?: string | null
              }[]
            | null
          cta?: {
            link?: {
              type?: ('reference' | 'custom') | null
              newTab?: boolean | null
              reference?:
                | ({
                    relationTo: 'pages'
                    value: number | string | PageUntyped
                  } | null)
                | ({
                    relationTo: 'posts'
                    value: number | string | PostUntyped
                  } | null)
                | ({
                    relationTo: 'albums'
                    value: number | string | AlbumUntyped
                  } | null)
              url?: string | null
              label?: string | null
            }
          }
          widget?: (NavPromoBlockUntyped | ListingBlockUntyped)[] | null
        }
        id?: string | null
      }[]
    | null
  ctas?:
    | {
        link?: {
          type?: ('reference' | 'custom') | null
          newTab?: boolean | null
          reference?:
            | ({
                relationTo: 'pages'
                value: number | string | PageUntyped
              } | null)
            | ({
                relationTo: 'posts'
                value: number | string | PostUntyped
              } | null)
            | ({
                relationTo: 'albums'
                value: number | string | AlbumUntyped
              } | null)
          url?: string | null
          label?: string | null
        }
        appearance?: ('default' | 'outline') | null
        id?: string | null
      }[]
    | null
  notifications?:
    | {
        message: RichText
        tone?: ('info' | 'urgent') | null
        dismissible?: boolean | null
        id?: string | null
      }[]
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt?: string | null
  createdAt?: string | null
}
export interface FooterUntyped {
  id: number | string
  contentColumns?:
    | {
        size?:
          | (
              | 'oneQuarter'
              | 'oneThird'
              | 'half'
              | 'twoThirds'
              | 'threeQuarters'
              | 'full'
            )
          | null
        richText?: RichText | null
        id?: string | null
      }[]
    | null
  navigationGroups?:
    | {
        label: string
        navigationLinks?:
          | {
              link: {
                type?: ('reference' | 'custom') | null
                newTab?: boolean | null
                reference?:
                  | ({
                      relationTo: 'pages'
                      value: number | string | PageUntyped
                    } | null)
                  | ({
                      relationTo: 'posts'
                      value: number | string | PostUntyped
                    } | null)
                  | ({
                      relationTo: 'albums'
                      value: number | string | AlbumUntyped
                    } | null)
                url?: string | null
                label: string
              }
              id?: string | null
            }[]
          | null
        id?: string | null
      }[]
    | null
  utilityLinks?:
    | {
        link: {
          type?: ('reference' | 'custom') | null
          newTab?: boolean | null
          reference?:
            | ({
                relationTo: 'pages'
                value: number | string | PageUntyped
              } | null)
            | ({
                relationTo: 'posts'
                value: number | string | PostUntyped
              } | null)
            | ({
                relationTo: 'albums'
                value: number | string | AlbumUntyped
              } | null)
          url?: string | null
          label: string
        }
        id?: string | null
      }[]
    | null
  socialLinks?:
    | {
        link: {
          network:
            | 'bluesky'
            | 'facebook'
            | 'github'
            | 'instagram'
            | 'linkedin'
            | 'pinterest'
            | 'twitch'
            | 'twitter'
            | 'vimeo'
            | 'youtube'
          url: string
          label?: string | null
        }
        id?: string | null
      }[]
    | null
  createdBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedBy?: {
    relationTo: 'users'
    value: number | string | UntypedDocument
  } | null
  updatedAt?: string | null
  createdAt?: string | null
}
