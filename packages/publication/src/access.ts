import type { Access, Field, FieldAccess, PayloadRequest, Where } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import { publicationOptions, type PublicationAccess } from './options'
import { tr } from './translations/labels'

/** One of the permissions a site gives for the module. */
type PermissionName = keyof PublicationAccess

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A permission answers at once:
 * a promise or a `Where` would read as yes, so either is refused.
 */
const hasAnyPermission = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
  ...permissions: PermissionName[]
): boolean => {
  const { access } = publicationOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `publication: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

/** Collection access by any of the permissions. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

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

/**
 * The `access` field, editable on the publication only; its entries and
 * files copy it by hook, so the wall is one value wherever it is checked.
 */
export const accessField = ({ copied }: { copied: boolean }): Field => ({
  name: 'access',
  type: 'select',
  required: true,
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
