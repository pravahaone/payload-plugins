import { redirectsPlugin } from '@payloadcms/plugin-redirects'
import type { Field, FieldHook, Plugin, Validate } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { anyone, canManageRedirects } from '../access'
import { restrictPluginAuthorshipToStaff } from '../authorship'
import { getContentSlugMap } from '../options'
import { getPathOwner } from '../paths'
import {
  AUTOMATIC_CONTEXT,
  setRuleOrigin,
  normalizeFrom,
  REDIRECTS_SLUG,
} from '../redirects/rules'
import { registerAfterPlugins } from '../registry'
import { getSearchableRegistrations } from '../search/registry'
import { getLinkTargets, type ContentSlugMap } from '../slugs'
import { tr } from '../translations/labels'
import { revalidateRedirects } from './revalidate-redirects'

/**
 * Stores a rule's `from` without a locale prefix, so it matches a request's
 * path in any locale: an editor who types `/en/visit` has written `/visit`.
 */
const normalizeRedirectPath: FieldHook = ({ req, value }) => {
  if (typeof value !== 'string') return value
  const { localization } = req.payload.config
  return normalizeFrom(value, localization ? localization.localeCodes : [])
}

/**
 * Widens a rule's `to.reference` to every collection registered as
 * searchable, each of which has a path. The registry fills as the plugins
 * run, so the relationship is widened once every plugin has run.
 */
const destinationsFromRegistry: Plugin = (config) => {
  registerAfterPlugins(config, (config) => {
    const redirects = config.collections?.find(
      (collection) => collection.slug === REDIRECTS_SLUG,
    )
    const to = redirects?.fields.find(
      (field): field is Extract<Field, { name: string; type: 'group' }> =>
        fieldAffectsData(field) &&
        field.name === 'to' &&
        field.type === 'group',
    )
    const reference = to?.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'reference',
    )
    if (reference?.type !== 'relationship') return
    const known = new Set(
      config.collections?.map((collection) => collection.slug) ?? [],
    )
    const addressed = getSearchableRegistrations(config)
      .map((entry) => entry.collection)
      .filter((slug) => known.has(slug))
    const relationTo = [
      ...new Set([
        ...(Array.isArray(reference.relationTo)
          ? reference.relationTo
          : [reference.relationTo]),
        ...addressed,
      ]),
    ]
    reference.relationTo = relationTo as typeof reference.relationTo
  })
  return config
}

/** Returns Payload's redirects plugin, pointing at the pages and posts. */
const pluginFor = (slugs: ContentSlugMap): Plugin =>
  redirectsPlugin({
    collections: getLinkTargets(slugs),
    // 307 and 308 only, as Next redirects: both keep the request's method.
    redirectTypes: ['307', '308'],
    overrides: {
      // The redirects plugin names `read` only, and Payload lets any
      // signed-in user do what a collection does not name; a redirect sends
      // visitors wherever it says, so writing one is `manageRedirects`'.
      access: {
        create: canManageRedirects,
        delete: canManageRedirects,
        read: anyone,
        update: canManageRedirects,
      },
      admin: {
        defaultColumns: ['from', 'to.type', 'origin', 'createdAt'],
      },
      // @ts-expect-error - This is a valid override, mapped fields don't resolve to the same type
      fields: ({ defaultFields }) => [
        ...defaultFields.map((field) => {
          // A field that holds data, by its name.
          if (!fieldAffectsData(field)) return field
          switch (field.name) {
            case 'from':
              return {
                ...field,
                // A person may not redirect a path another plugin serves. A
                // rule a move leaves behind may: it stands where the moved
                // document stood, perhaps inside a plugin's segment (a post
                // that changed kind), where the route finds nothing for the
                // old slug and leaves the visitor to the rule. So a person
                // may save such a rule again with its path unchanged.
                validate: ((value, { previousValue, req }) => {
                  if (!value || req.context?.[AUTOMATIC_CONTEXT]) return true
                  if (value === previousValue) return true
                  const owner = getPathOwner(req.payload, value)
                  return owner
                    ? `"${value}" is reserved by the ${owner} module and cannot be used as a site path.`
                    : true
                }) satisfies Validate<string>,
                hooks: { beforeValidate: [normalizeRedirectPath] },
                admin: {
                  ...field.admin,
                  description: tr('content:redirects.fromDescription'),
                },
              }
            case 'type':
              return {
                ...field,
                defaultValue: '307',
              }
            default:
              return field
          }
        }),
        {
          type: 'checkbox',
          name: 'active',
          defaultValue: true,
        },
        {
          // Who made the rule: the plugin, following a move, changes and
          // deletes only its own; a person's rule is never removed, and a
          // page cannot take its path.
          name: 'origin',
          type: 'select',
          admin: {
            description: tr('content:redirects.originDescription'),
            position: 'sidebar',
            readOnly: true,
          },
          defaultValue: 'editor',
          index: true,
          options: [
            { label: tr('content:redirects.byHand'), value: 'editor' },
            { label: tr('content:redirects.byMove'), value: 'automatic' },
          ],
          required: true,
        },
      ],
      hooks: {
        afterChange: [revalidateRedirects],
        afterDelete: [revalidateRedirects],
        beforeChange: [setRuleOrigin],
      },
      // Payload versions every collection unless told otherwise; a rule has
      // no drafts and needs no history.
      versions: false,
    },
  })

export const redirects: Plugin = async (config) => {
  const installed = await destinationsFromRegistry(
    await pluginFor(getContentSlugMap(config))(config),
  )
  return {
    ...installed,
    collections: restrictPluginAuthorshipToStaff(installed.collections, [
      REDIRECTS_SLUG,
    ]),
  }
}
