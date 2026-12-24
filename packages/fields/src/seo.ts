import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from '@payloadcms/plugin-seo/fields'
import type { CollectionSlug, Field, Tab } from 'payload'

/**
 * Returns plugin-seo's fields as a document carries them under `meta`, placed
 * by the collection that wants them, as Payload's templates place them;
 * plugin-seo finds them and generates for them. The container's name is what
 * the fields' paths (`titlePath: 'meta.title'`) point at, so it and they change
 * together. `image` is optional.
 */
const metaFields = ({
  image = true,
  media = 'media',
}: {
  /** Whether to add the Open Graph image upload, `true` by default. */
  image?: boolean
  /** The upload collection of the Open Graph image, `media` by default. */
  media?: CollectionSlug
} = {}): Field[] => [
  // A widget, not a stored field; its paths name this container's siblings.
  OverviewField({
    descriptionPath: 'meta.description',
    imagePath: image ? 'meta.image' : undefined,
    titlePath: 'meta.title',
  }),
  MetaTitleField({ hasGenerateFn: true }),
  // Without `image` the column does not exist, so flipping it is a migration.
  // The upload collection may hold videos and files too, so the field offers
  // images only, and Payload refuses another kind when the document is
  // published.
  ...(image
    ? [
        MetaImageField({
          overrides: { filterOptions: { mimeType: { contains: 'image/' } } },
          relationTo: media,
        }),
      ]
    : []),
  MetaDescriptionField({}),
  // `hasGenerateFn` needs the plugin's `generateURL`, or the preview has no
  // URL.
  PreviewField({
    descriptionPath: 'meta.description',
    hasGenerateFn: true,
    titlePath: 'meta.title',
  }),
]

type MetaOptions = Parameters<typeof metaFields>[0]

// "SEO" in every language the admin panel speaks, as plugin-seo labels its own.
const LABEL = 'SEO'

/** Returns the `meta` tab, for a collection whose fields are in `tabs`. */
export const metaTab = (options?: MetaOptions): Tab => ({
  name: 'meta',
  fields: metaFields(options),
  label: LABEL,
})

/** Returns the `meta` group, the shape of `metaTab`, for a flat `fields`. */
export const metaGroup = (options?: MetaOptions): Field => ({
  name: 'meta',
  type: 'group',
  fields: metaFields(options),
  label: LABEL,
})
