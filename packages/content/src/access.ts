import type {
  Access,
  AccessArgs,
  CollectionSlug,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { hasLocalizeStatusEnabled } from 'payload/shared'

import { publishedWhere } from '@pravahaone/shared/payload'

import { contentOptions, type ContentAccess } from './options'

/** One of the permissions a site gives for the module. */
type PermissionName = keyof ContentAccess

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A permission answers at once:
 * a promise or a `Where` would read as yes, so either is refused.
 */
export const hasAnyPermission = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
  ...permissions: PermissionName[]
): boolean => {
  const { access } = contentOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `content: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

/** Collection access by any of the permissions. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Field access by any of the permissions. */
export const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Anyone, signed in or not. */
export const anyone: Access = () => true

/** `publishedWhere`, from inside a collection's read rule. */
export const published = ({
  req,
  slug,
}: Pick<AccessArgs, 'req' | 'slug'>): Where =>
  publishedWhere(req.payload, slug, req.locale)

/** Whoever works on pages or posts reads the ones not yet published. */
const READS_DRAFTS: PermissionName[] = [
  'managePages',
  'managePosts',
  'authorPosts',
]

/**
 * Who reaches the content module's records: each check names the
 * permission it needs and nothing more.
 */
export const canPages = can('managePages')
/** Whoever works on pages or posts also keeps the editorial records. */
export const canRecords = can(...READS_DRAFTS)
export const canForms = can('manageForms')
export const canRedirects = can('manageRedirects')
export const canManageHeaderAndFooter = can('manageHeaderAndFooter')
export const canUpdateLegalDocuments = can('updateLegalDocuments')
export const canManageLegalDocuments = can('manageLegalDocuments')
export const canSearchIndex = can('reindexSearch')
export const formsFieldLevel: FieldAccess = canFieldLevel('manageForms')

/** A tag is managed by `manageTags`, and added by whoever writes a post that needs one. */
export const canTags = can('manageTags')
export const canAddTags = can('manageTags', 'authorPosts')

/** Everything for whoever works on pages or posts; the published ones for everyone else. */
export const draftsOrPublished: Access = (args) =>
  hasAnyPermission(args.req, ...READS_DRAFTS) ? true : published(args)

/**
 * Every post for `managePosts`; for `authorPosts`, the posts one started,
 * by Payload's `createdBy` stamp, or is listed on. A `Where` and not a
 * boolean, so an author's list narrows to their own and does not refuse.
 */
export const ownPostsOrAll: Access = ({ req }): boolean | Where => {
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

/** The languages a collection keeps a status in, where Payload keeps one for each. */
const statusLanguages = ({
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

/** Published in any language, whatever language the request is in. */
const publishedAnywhere = (args: Pick<AccessArgs, 'req' | 'slug'>): Where => {
  const languages = statusLanguages(args)
  return languages
    ? {
        or: languages.map((code) => ({
          [`_status.${code}`]: { equals: 'published' },
        })),
      }
    : { _status: { equals: 'published' } }
}

/**
 * What whoever may not publish reaches: Payload's constraint on `_status`,
 * a draft, and published in no language where each has a status. A language
 * a document was never saved in has none, which `not_equals` passes.
 */
const draftsOnly = (args: Pick<AccessArgs, 'req' | 'slug'>): Where => {
  const languages = statusLanguages(args)
  return languages
    ? {
        and: languages.map((code) => ({
          [`_status.${code}`]: { not_equals: 'published' },
        })),
      }
    : { _status: { equals: 'draft' } }
}

/**
 * A collection's `create`, `update` and `delete` out of `reach`, its own
 * rule for who writes it, with publishing kept to `publishContent` as Payload
 * gates it: without it the change to published is refused, and a
 * constraint on `_status` leaves only drafts to change or remove.
 */
export const publishGated = (
  reach: Access,
): Record<'create' | 'delete' | 'update', Access> => {
  const change: Access = async (args) => {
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
          and: [{ id: { equals: id } }, publishedAnywhere({ req, slug })],
        },
      })
      if (totalDocs > 0) return false
    }
    const drafts = draftsOnly({ req, slug })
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
    delete: change,
    update: change,
  }
}

/**
 * Grants read access to legal documents: every document to whoever keeps
 * their text or which documents exist, the published ones to everyone else.
 */
export const legalOrPublished: Access = (args) =>
  hasAnyPermission(args.req, 'updateLegalDocuments', 'manageLegalDocuments')
    ? true
    : published(args)
