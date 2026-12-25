import {
  createDataloaderCacheKey,
  type Access,
  type CollectionBeforeReadHook,
  type CollectionConfig,
  type FieldHook,
  type TextareaFieldValidation,
  type TypeWithID,
} from 'payload'
import { textarea } from 'payload/shared'

import { getId } from '@pravahaone/shared'
import {
  getDefaultLocale,
  revalidateAddressed,
  slugifyValue,
} from '@pravahaone/shared/payload'

import { canManageRecords, createPublishingAccess, published } from '../access'
import { buildPagePath } from '../lib/build-page-path'
import { buildPostPath } from '../lib/build-post-path'
import { getGlobalTag } from '../lib/get-global-tag'
import { getContentOptions, getContentSlugMap } from '../options'
import { getLinkTargets, type ContentSlugMap } from '../slugs'
import { tr } from '../translations/labels'

/** The most characters a person may write as a meaning. */
const MEANING_LENGTH = 240

/** An entry as stored: its words by language, before Payload picks one. */
type StoredEntry = TypeWithID &
  Partial<
    Record<
      'expansion' | 'meaning' | 'term',
      null | Record<string, null | string | undefined>
    >
  > & {
    _status?: null | Record<string, string> | string
    language?: string
    path?: null | string
    slug?: null | string
  }

/**
 * Validates the meaning's length where a person writes it. A write no person
 * makes may be longer: a machine translation can be longer than its source,
 * and a refused one would leave the entry without that language.
 */
const validateMeaning: TextareaFieldValidation = (value, options) =>
  textarea(
    value,
    options.req.user ? options : { ...options, maxLength: undefined },
  )

/**
 * Sets an entry's words in one language before Payload falls back field by
 * field: the language asked for where the meaning is written in it, else the
 * first fallback that has a meaning. `language` says which. Without this, an
 * entry could join a term in one language to a meaning in another, and a page
 * could not tell. A read of every language, or without fallback, is left as
 * it is.
 */
const setLanguage: CollectionBeforeReadHook<StoredEntry> = ({ doc, req }) => {
  const { fallbackLocale, locale } = req
  const meanings = doc.meaning
  if (!locale || locale === 'all' || !meanings || typeof meanings !== 'object')
    return doc
  const language = [locale, fallbackLocale]
    .flat()
    .find((code) => code && meanings[code])
  if (!language) return doc
  doc.language = language
  doc.meaning = { [locale]: meanings[language] }
  if (doc.term?.[language]) doc.term = { [locale]: doc.term[language] }
  if (doc.expansion) doc.expansion = { [locale]: doc.expansion[language] }
  return doc
}

/**
 * Grants read access to entries; drafts only to who works on them. One
 * published in the default language is there in every other, except where it
 * was unpublished: that is how an editor keeps a term out of one language. A
 * language nobody wrote has no status.
 */
const canReadEntry: Access = (args) => {
  if (canManageRecords(args)) return true
  const where = published(args)
  // `or` is there for a language that falls back to the default one.
  return where.or
    ? { and: [where, { _status: { not_equals: 'draft' } }] }
    : where
}

/**
 * Sets an entry's `path` without its locale, as a page's `path` is: its place
 * on the glossary page. It has none where `canReadEntry` keeps the entry from
 * a visitor, so a read that skips access rules can tell.
 */
const setPath =
  (path: string): CollectionBeforeReadHook<StoredEntry> =>
  ({ doc, req }) => {
    const status = doc._status
    const isListed =
      (status && typeof status === 'object'
        ? (status[req.locale ?? ''] ?? status[getDefaultLocale(req.payload)!])
        : status) === 'published'
    doc.path =
      isListed && doc.slug
        ? `${path.slice(1)}#${encodeURIComponent(doc.slug)}`
        : null
    return doc
  }

/**
 * Returns the path, without its locale, of the page an entry's `page` names,
 * where the reader may open it. The path is read here because a page reads a
 * linked entry at a depth that leaves the entry's own relationships as ids.
 * Payload's data loader reads the pages of many entries in one query.
 */
const readPagePath: FieldHook = async ({
  draft = false,
  overrideAccess = false,
  req,
  siblingData,
}) => {
  const page = siblingData.page as
    | null
    | undefined
    | { relationTo: string; value: never }
  const id = getId(page?.value)
  if (!page || !id) return null
  const doc = (await req.payloadDataLoader.load(
    createDataloaderCacheKey({
      collectionSlug: page.relationTo,
      currentDepth: 0,
      depth: 0,
      docID: id,
      draft,
      fallbackLocale: req.fallbackLocale as never,
      locale: req.locale as string,
      overrideAccess,
      select: { path: true, slug: true },
      showHiddenFields: false,
      transactionID: req.transactionID as number,
    }),
  )) as null | { path?: null | string; slug?: null | string }
  if (!doc) return null
  return page.relationTo === getContentSlugMap(req.payload).pages
    ? buildPagePath(doc) || '/'
    : buildPostPath(doc)
}

/**
 * Builds the glossary collection: terms with a short meaning, which an author
 * marks in a text by linking the word to the entry. An entry has no page of
 * its own: its place is on the glossary page, at `path`.
 */
export const createGlossaryCollection = (
  slugs: ContentSlugMap,
  path: string,
): CollectionConfig => {
  const revalidateGlossary = revalidateAddressed({
    pathOf: () => path,
    revalidate: (req) => getContentOptions(req.payload).revalidate,
    // Any page may show the entry beside a word, and nothing records which:
    // the header's tag is on every page an app caches.
    tags: [getGlobalTag(slugs.header)],
  })
  return {
    slug: slugs.glossary,
    access: {
      ...createPublishingAccess(canManageRecords),
      read: canReadEntry,
      // An old published version keeps text since removed, so versions are for
      // whoever reads drafts.
      readVersions: canManageRecords,
    },
    admin: {
      defaultColumns: ['term', 'expansion', '_status', 'updatedAt'],
      description: tr('content:glossary.collectionDescription'),
      useAsTitle: 'term',
    },
    // What a link to an entry brings: all a page needs to show the meaning
    // beside the word, and an email or an e-book to link to the entry.
    defaultPopulate: {
      _status: true,
      expansion: true,
      language: true,
      meaning: true,
      page: true,
      pagePath: true,
      path: true,
      slug: true,
      term: true,
    },
    defaultSort: 'term',
    fields: [
      {
        name: 'term',
        type: 'text',
        admin: { description: tr('content:glossary.termDescription') },
        label: tr('content:glossary.term'),
        localized: true,
        required: true,
      },
      {
        name: 'expansion',
        type: 'text',
        admin: { description: tr('content:glossary.expansionDescription') },
        label: tr('content:glossary.expansion'),
        localized: true,
      },
      {
        name: 'meaning',
        type: 'textarea',
        admin: { description: tr('content:glossary.meaningDescription') },
        label: tr('content:glossary.meaning'),
        localized: true,
        maxLength: MEANING_LENGTH,
        required: true,
        validate: validateMeaning,
      },
      {
        name: 'page',
        type: 'relationship',
        admin: { description: tr('content:glossary.pageDescription') },
        label: tr('content:glossary.page'),
        relationTo: getLinkTargets(slugs),
      },
      {
        name: 'pagePath',
        type: 'text',
        admin: { hidden: true },
        hooks: { afterRead: [readPagePath] },
        virtual: true,
      },
      { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'term' },
      // The language `term`, `expansion` and `meaning` were read in, which
      // `setLanguage` sets. Never stored.
      {
        name: 'language',
        type: 'text',
        admin: { hidden: true },
        virtual: true,
      },
      // Its place on the glossary page, which `setPath` sets. Never stored.
      { name: 'path', type: 'text', admin: { hidden: true }, virtual: true },
    ],
    hooks: {
      afterChange: [revalidateGlossary.afterChange],
      afterDelete: [revalidateGlossary.afterDelete],
      beforeChange: [revalidateGlossary.beforeChange],
      beforeRead: [setLanguage, setPath(path)],
    },
    labels: {
      plural: tr('content:glossary.plural'),
      singular: tr('content:glossary.singular'),
    },
    versions: { drafts: true, maxPerDoc: 20 },
  }
}
