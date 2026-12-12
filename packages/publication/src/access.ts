import type { Access, Field, FieldAccess, PayloadRequest, Where } from 'payload'

import {
  isPublished,
  permissionChecks,
  publishedWhere,
} from '@pravahaone/shared/payload'

import { publicationOptions, type PublicationAccess } from './options'
import { PUBLICATIONS_SLUG } from './slugs'
import { tr } from './translations/labels'

/** One of the permissions a site gives for the module. */
type PermissionName = keyof PublicationAccess

const checks = permissionChecks<PermissionName>(
  'publication',
  (payload) => publicationOptions(payload).access,
)

/** Whether the request's person holds any of the permissions, and access by them. */
export const { can } = checks
const { hasAnyPermission } = checks

/** Anyone, signed in or not. */
export const anyone: Access = () => true

/**
 * Who may read a publication: everyone, anyone signed in (`member`), or
 * whoever the site says reads restricted ones (`restricted`).
 */
export const ACCESS_VALUES = ['public', 'member', 'restricted'] as const

/** The wall's values the request's reader passes besides `public`; the search index reads its rows by them too. */
export const accessValuesOf = (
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

/** Who keeps publications, and who keeps their files. */
export const canPublications = can('managePublications')
/** The same, for a field: who edits a publication, which visitors are not shown. */
export const canPublicationsFieldLevel: FieldAccess = ({ req }) =>
  hasAnyPermission(req, 'managePublications')
export const canFiles = can('managePublicationFiles', 'managePublications')

const wallOf = (req: Pick<PayloadRequest, 'payload' | 'user'>): Where => ({
  access: {
    in: ['public', ...accessValuesOf(req)],
  },
})

/**
 * The wall as a query, for publications and their entries: whoever keeps
 * publications reads everything, drafts included; anyone else, what is
 * published behind a value they pass.
 */
export const readByAccess: Access = ({ req, slug }) => {
  if (hasAnyPermission(req, 'managePublications')) return true
  return {
    and: [publishedWhere(req.payload, slug, req.locale), wallOf(req)],
  }
}

/**
 * The same wall for the files, which keep no drafts: whoever keeps
 * publications or files reads every one.
 */
export const readByAccessNoDrafts: Access = ({ req }) => {
  if (hasAnyPermission(req, 'managePublications', 'managePublicationFiles'))
    return true
  return wallOf(req)
}

/** What the site serves of a publication: its wall while published, else none, and its slug. */
export type LiveWall = { access: null | string; slug: null | string }

/**
 * The wall a publication puts on its entries and files: its own while it is
 * published, and none while it is not, which no reader passes. Read from
 * the publication's stored row, which a draft saved over a published
 * publication leaves as it was.
 */
export const liveWallOf = async (
  req: PayloadRequest,
  id: number | string,
): Promise<LiveWall> => {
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
