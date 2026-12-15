import type { Access, Field, FieldAccess, PayloadRequest, Where } from 'payload'

import {
  isPublished,
  createPermissionChecks,
  buildPublishedWhere,
} from '@pravahaone/shared/payload'

import { getPublicationOptions, type PublicationAccess } from './options'
import { PUBLICATIONS_SLUG } from './slugs'
import { tr } from './translations/labels'

/** One of the plugin's permissions. */
type PermissionName = keyof PublicationAccess

const checks = createPermissionChecks<PermissionName>(
  'publication',
  (payload) => getPublicationOptions(payload).access,
)

/** Returns an `Access` true for whoever holds any of the named permissions. */
export const { can } = checks
const { hasAnyPermission } = checks

/** Grants access to anyone, signed in or not. */
export const anyone: Access = () => true

/**
 * The values of a publication's `access` field: `'public'` for everyone,
 * `'member'` for anyone signed in, and `'restricted'` for whoever has the
 * `readRestrictedPublications` permission.
 */
export const ACCESS_VALUES = ['public', 'member', 'restricted'] as const

/**
 * Returns the `access` values besides `'public'` a signed-in person may
 * read: `'member'`, and `'restricted'` with `readRestrictedPublications`.
 */
export const getPassedAccessValues = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
): string[] =>
  req.user
    ? [
        'member',
        ...(hasAnyPermission(req, 'readRestrictedPublications')
          ? ['restricted']
          : []),
      ]
    : []

/** Grants access to whoever has `managePublications`. */
export const canManagePublications = can('managePublications')
/** Grants field access to whoever has `managePublications`. */
export const canManagePublicationsField: FieldAccess = ({ req }) =>
  hasAnyPermission(req, 'managePublications')
/**
 * Grants access to whoever has `managePublicationFiles` or
 * `managePublications`.
 */
export const canManagePublicationFiles = can(
  'managePublicationFiles',
  'managePublications',
)

const buildAccessWhere = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
): Where => ({
  access: {
    in: ['public', ...getPassedAccessValues(req)],
  },
})

/**
 * Grants read access to publications and entries: everything, drafts
 * included, to whoever has `managePublications`; to anyone else, what is
 * published with an `access` value they may read.
 */
export const canReadPublications: Access = ({ req, slug }) => {
  if (hasAnyPermission(req, 'managePublications')) return true
  return {
    and: [
      buildPublishedWhere(req.payload, slug, req.locale),
      buildAccessWhere(req),
    ],
  }
}

/**
 * Grants read access to files, which have no drafts: every file to whoever
 * has `managePublications` or `managePublicationFiles`; to anyone else, a
 * file with an `access` value they may read.
 */
export const canReadPublicationFiles: Access = ({ req }) => {
  if (hasAnyPermission(req, 'managePublications', 'managePublicationFiles'))
    return true
  return buildAccessWhere(req)
}

/** A publication's slug, and its `access` value while it is published. */
export type PublishedAccess = { access: null | string; slug: null | string }

/**
 * Returns a publication's slug and the `access` value its entries and files
 * copy: its own while it is published, else null, which no reader passes.
 * Read from the publication's stored row, which a draft saved over a
 * published publication leaves as it was.
 */
export const getPublishedPublicationAccess = async (
  req: PayloadRequest,
  id: number | string,
): Promise<PublishedAccess> => {
  const stored = (await req.payload.db.findOne({
    collection: PUBLICATIONS_SLUG,
    locale: 'all',
    req,
    where: { id: { equals: id } },
  })) as {
    _status?: unknown
    access?: null | string
    slug?: null | string
  } | null
  return {
    access: isPublished(stored?._status) ? (stored?.access ?? null) : null,
    slug: stored?.slug ?? null,
  }
}

/**
 * The `access` field, editable on the publication only. Its entries and
 * files copy it (`copied: true`) at every save while it is published, so
 * each is read by its own value.
 */
export const accessField = ({ copied }: { copied: boolean }): Field => ({
  name: 'access',
  type: 'select',
  // A copy is empty while its publication is not published.
  required: !copied,
  defaultValue: 'member',
  options: ACCESS_VALUES.map((value) => ({
    label: tr(`publication:access.${value}`),
    value,
  })),
  index: true,
  admin: {
    description: tr(
      copied
        ? 'publication:access.copiedDescription'
        : 'publication:access.description',
    ),
    position: 'sidebar',
    readOnly: copied,
  },
})
