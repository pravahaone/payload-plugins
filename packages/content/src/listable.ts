import type { ListableEntry } from './blocks/listing/registry'
import type { PostKind } from './collections/posts/kinds'
import { buildAlbumPath } from './lib/build-album-path'
import { buildPagePath } from './lib/build-page-path'
import { buildPostPath } from './lib/build-post-path'
import { localizeHref } from './lib/localize-href'
import type { EditorialRecordsConfig } from './records/options'
import type { ContentSlugMap } from './slugs'
import { tr } from './translations/labels'

/**
 * Returns the pages' listing registration: where an item's parts are, what
 * an editor may narrow by, and the order where the editor picks none.
 */
export const pagesListable = (
  slugs: ContentSlugMap,
): readonly ListableEntry[] => [
  {
    // A page's address is its stored path.
    addressField: 'path',
    collection: slugs.pages,
    fields: {
      date: 'publishedAt',
      image: 'meta.image',
      summary: 'meta.description',
      title: 'title',
    },
    filters: [
      {
        hasMany: false,
        label: tr('content:listing.filters.beneath'),
        name: 'parent',
        relationTo: slugs.pages,
        type: 'relationship',
      },
    ],
    href: (locales, path, locale) =>
      localizeHref(locales, buildPagePath({ path }) || '/', locale),
    label: 'content.listing.groups.pages',
    // The order editors dragged the pages into.
    sort: '_order',
  },
]

/**
 * Returns the posts' listing registration, narrowed by kind, so a
 * section's index and a panel's widget list one sort of writing, and by tag.
 */
export const postsListable = (
  kinds: readonly PostKind[],
  slugs: ContentSlugMap,
): ListableEntry => ({
  addressField: 'path',
  collection: slugs.posts,
  fields: {
    date: 'publishedAt',
    image: 'meta.image',
    summary: 'meta.description',
    title: 'title',
  },
  filters: [
    {
      label: tr('content:postKind'),
      name: 'kind',
      options: kinds.map(({ label, value }) => ({
        label: label.startsWith('content:') ? tr(label as never) : label,
        value,
      })),
      type: 'select',
    },
    {
      label: tr('content:listing.filters.tags'),
      name: 'tags',
      relationTo: slugs.tags,
      type: 'relationship',
    },
  ],
  href: (locales, path, locale) =>
    localizeHref(locales, buildPostPath({ path }), locale),
  label: 'content.listing.groups.posts',
  sort: '-publishedAt',
})

/**
 * Returns the editorial records' listing registrations. A place or a
 * facility is narrowed by its kind and by what it is inside; a biography
 * by nothing; a timeline entry by whose lives and which place it names,
 * oldest first. A quote is listed by its words, with who said it, newest
 * first. Records are listed and not linked: a record's own `link` says
 * where a reader goes.
 */
export const recordsListable = ({
  kinds,
  slugMap: slugs,
}: EditorialRecordsConfig): readonly ListableEntry[] => [
  {
    collection: slugs.biographies,
    fields: {
      image: 'portrait',
      readerLink: 'link',
      summary: 'role',
      title: 'name',
    },
    label: 'content.listing.groups.biographies',
    sort: 'name',
  },
  {
    collection: slugs.places,
    fields: {
      coordinates: 'coordinates',
      image: 'picture',
      kind: 'kind',
      location: 'address',
      readerLink: 'link',
      summary: 'description',
      title: 'name',
    },
    kinds: kinds.places,
    filters: [
      {
        label: tr('content:kind'),
        name: 'kind',
        options: kinds.places.map(({ label, value }) => ({
          label: label.startsWith('content:') ? tr(label as never) : label,
          value,
        })),
        type: 'select',
      },
      {
        hasMany: false,
        label: tr('content:listing.filters.inside'),
        name: 'parent',
        nested: true,
        relationTo: slugs.places,
        type: 'relationship',
      },
    ],
    label: 'content.listing.groups.places',
    sort: 'name',
  },
  {
    collection: slugs.facilities,
    fields: {
      coordinates: 'coordinates',
      image: 'picture',
      kind: 'kind',
      readerLink: 'link',
      summary: 'description',
      title: 'name',
    },
    kinds: kinds.facilities,
    filters: [
      {
        label: tr('content:kind'),
        name: 'kind',
        options: kinds.facilities.map(({ label, value }) => ({
          label: label.startsWith('content:') ? tr(label as never) : label,
          value,
        })),
        type: 'select',
      },
      {
        hasMany: false,
        label: tr('content:listing.filters.inside'),
        name: 'parent',
        nested: true,
        relationTo: slugs.facilities,
        type: 'relationship',
      },
    ],
    label: 'content.listing.groups.facilities',
    sort: 'name',
  },
  {
    collection: slugs.timelineEntries,
    fields: {
      date: 'when.date',
      dated: 'when',
      image: 'picture',
      location: 'place.name',
      readerLink: 'link',
      summary: 'summary',
      title: 'title',
    },
    filters: [
      {
        hasMany: true,
        label: tr('content:people'),
        name: 'biographies',
        relationTo: slugs.biographies,
        type: 'relationship',
      },
      {
        hasMany: false,
        label: tr('content:place'),
        name: 'place',
        relationTo: slugs.places,
        type: 'relationship',
      },
    ],
    label: 'content.listing.groups.timelineEntries',
    sort: 'when.date',
  },
  {
    collection: slugs.quotes,
    fields: { summary: 'speaker.name', title: 'text' },
    filters: [
      {
        hasMany: true,
        label: tr('content:quoteSpeaker'),
        name: 'speaker',
        relationTo: slugs.biographies,
        type: 'relationship',
      },
    ],
    label: 'content.listing.groups.quotes',
    sort: '-createdAt',
  },
]

/**
 * Returns the listing registrations of albums and their photos: an album
 * by its cover, a photo by itself, each linking to the album's page. Read
 * as a visitor reads them, so only what everyone may see is listed; the
 * pictures come from their generated sizes, never the image optimizer, so
 * a photo taken down leaves no copy there.
 */
export const albumsListable = (
  slugs: ContentSlugMap,
): readonly ListableEntry[] => [
  {
    collection: slugs.albums,
    fields: {
      date: 'date',
      image: 'cover',
      summary: 'description',
      title: 'title',
    },
    filters: [
      {
        label: tr('content:listing.filters.tags'),
        name: 'tags',
        relationTo: slugs.tags,
        type: 'relationship',
      },
    ],
    href: (locales, slug, locale) =>
      localizeHref(locales, buildAlbumPath(slug), locale),
    imagesFromSizes: true,
    label: 'content.listing.groups.albums',
    sort: '-date',
  },
  {
    // A photo has no page of its own: it links to its album's.
    addressField: 'album.slug',
    collection: slugs.albumPhotos,
    fields: { image: '.', summary: 'caption', title: 'alt' },
    filters: [
      {
        label: tr('content:listing.filters.tags'),
        name: 'tags',
        relationTo: slugs.tags,
        type: 'relationship',
      },
      {
        // What its album is about, where the photo says nothing of its own.
        field: 'album.tags',
        label: tr('content:listing.filters.albumTags'),
        name: 'albumTags',
        relationTo: slugs.tags,
        type: 'relationship',
      },
      {
        hasMany: false,
        label: tr('content:albums.photos.album'),
        name: 'album',
        relationTo: slugs.albums,
        type: 'relationship',
      },
    ],
    href: (locales, slug, locale) =>
      localizeHref(locales, buildAlbumPath(slug), locale),
    imagesFromSizes: true,
    label: 'content.listing.groups.photos',
  },
]
