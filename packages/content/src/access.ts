import type {
  Access,
  AccessArgs,
  CollectionSlug,
  FieldAccess,
  Where,
} from 'payload'
import { hasLocalizeStatusEnabled } from 'payload/shared'

import {
  createPermissionChecks,
  buildPublishedWhere,
} from '@pravahaone/shared/payload'

import {
  getContentOptions,
  type ContentAccess,
  type Permission,
} from './options'

/** The name of one of the plugin's permissions (`access`). */
type PermissionName = keyof ContentAccess

const checks = createPermissionChecks<PermissionName>(
  'content',
  (payload) => getContentOptions(payload).access,
)

/**
 * The plugin's permission checks: `hasAnyPermission` answers whether the
 * request's person holds any of the permissions, `can` and `canFieldLevel`
 * build collection and field access from them.
 */
export const { can, canFieldLevel, hasAnyPermission } = checks

/** Grants access to anyone, signed in or not. */
export const anyone: Access = () => true

/** Returns `buildPublishedWhere`'s constraint, for a read access rule. */
export const published = ({
  req,
  slug,
}: Pick<AccessArgs, 'req' | 'slug'>): Where =>
  buildPublishedWhere(req.payload, slug, req.locale)

/** The permissions whose holders read pages and posts not yet published. */
const READS_DRAFTS: PermissionName[] = [
  'managePages',
  'managePosts',
  'authorPosts',
]

/** Answers whether the request's person manages pages (`managePages`). */
export const canManagePages = can('managePages')
/** Answers whether the request's person works on pages, posts and records. */
export const canManageRecords = can(...READS_DRAFTS)
export const canManageForms = can('manageForms')
export const canManageRedirects = can('manageRedirects')
export const canManageHeaderAndFooter = can('manageHeaderAndFooter')
/** Answers whether the request's person keeps the legal text. */
export const canUpdateLegalDocuments: Permission = ({ req }) =>
  hasAnyPermission(req, 'updateLegalDocuments')
export const canManageLegalDocuments = can('manageLegalDocuments')
export const canReindexSearch = can('reindexSearch')
export const canManageFormsField: FieldAccess = canFieldLevel('manageForms')

/**
 * Answers whether the request's person manages tags (`manageTags`);
 * `canAddTags` also lets whoever writes posts add one.
 */
export const canManageTags = can('manageTags')
export const canAddTags = can('manageTags', 'authorPosts')

/** Grants read access to pages and posts; drafts only to who works on them. */
export const canReadContent: Access = (args) =>
  hasAnyPermission(args.req, ...READS_DRAFTS) ? true : published(args)

/**
 * Grants write access to posts: every post for `managePosts`; for
 * `authorPosts`, the posts the person created (Payload's `createdBy`) or is
 * listed on as an author. A `Where` and not a boolean, so an author's list
 * narrows to their own posts instead of being refused.
 */
export const canWritePosts: Access = ({ req }): boolean | Where => {
  const { user } = req
  if (!user) return false
  if (hasAnyPermission(req, 'managePosts')) return true
  if (!hasAnyPermission(req, 'authorPosts')) return false
  return {
    or: [
      { authors: { in: [user.id] } },
      { 'createdBy.value': { equals: user.id } },
    ],
  }
}

/** Returns the locales a collection keeps a `_status` each in, or undefined. */
const getStatusLanguages = ({
  req,
  slug,
}: Pick<AccessArgs, 'req' | 'slug'>): string[] | undefined => {
  const { localization } = req.payload.config
  return localization &&
    hasLocalizeStatusEnabled(
      req.payload.collections?.[slug as CollectionSlug]?.config ?? {},
    )
    ? localization.localeCodes
    : undefined
}

/** Returns a constraint that matches a document published in any locale. */
const buildPublishedAnywhereWhere = (
  args: Pick<AccessArgs, 'req' | 'slug'>,
): Where => {
  const languages = getStatusLanguages(args)
  return languages
    ? {
        or: languages.map((code) => ({
          [`_status.${code}`]: { equals: 'published' },
        })),
      }
    : { _status: { equals: 'published' } }
}

/**
 * Returns the constraint on `_status` for whoever may not publish: a draft,
 * or, where each locale has a status, published in no locale. A locale a
 * document was never saved in has no status, which `not_equals` passes.
 */
const buildDraftsWhere = (args: Pick<AccessArgs, 'req' | 'slug'>): Where => {
  const languages = getStatusLanguages(args)
  return languages
    ? {
        and: languages.map((code) => ({
          [`_status.${code}`]: { not_equals: 'published' },
        })),
      }
    : { _status: { equals: 'draft' } }
}

/**
 * Builds a collection's `create`, `update` and `delete` access from `reach`,
 * its own rule for who writes it, keeping publishing to `publishContent`:
 * without it, a change to published is refused, and a constraint on
 * `_status` leaves only drafts to change or remove.
 */
export const createPublishingAccess = (
  reach: Access,
): Record<'create' | 'delete' | 'update', Access> => {
  const canChangeDocuments: Access = async (args) => {
    const { id, data, req, slug } = args
    const reached = await reach(args)
    if (!reached || hasAnyPermission(req, 'publishContent')) return reached
    if (data?._status === 'published') return false
    // Payload finds the document an update names by its latest version, so
    // a draft saved over a published one would pass the constraint and a
    // plain save of it take the document down: an update, which comes with
    // data, is asked of the stored document too. One by query names no id
    // and is left to the constraint.
    if (data && id !== undefined) {
      const { totalDocs } = await req.payload.count({
        collection: slug as CollectionSlug,
        overrideAccess: true,
        req,
        where: {
          and: [
            { id: { equals: id } },
            buildPublishedAnywhereWhere({ req, slug }),
          ],
        },
      })
      if (totalDocs > 0) return false
    }
    const drafts = buildDraftsWhere({ req, slug })
    return reached === true ? drafts : { and: [reached, drafts] }
  }
  return {
    // Payload asks `create` with the document to be, and a copy of a
    // published one is published unless told otherwise, so the rule asks
    // for `draft` and does not only refuse `published`. Asked with no
    // document, it answers whether one may be started at all.
    create: async (args) =>
      Boolean(await reach(args)) &&
      (!args.data ||
        args.data._status === 'draft' ||
        hasAnyPermission(args.req, 'publishContent')),
    delete: canChangeDocuments,
    update: canChangeDocuments,
  }
}

/**
 * Grants read access to legal documents: every document to whoever keeps
 * their text or which documents exist, the published ones to everyone else.
 */
export const canReadLegalDocuments: Access = (args) =>
  hasAnyPermission(args.req, 'updateLegalDocuments', 'manageLegalDocuments')
    ? true
    : published(args)
