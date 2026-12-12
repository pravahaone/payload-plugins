import { redirectsPlugin } from '@payloadcms/plugin-redirects'
import type { Field, FieldHook, Plugin, Validate } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { anyone, canRedirects } from '../access'
import { staffOnlyAuthorshipOf } from '../authorship'
import { contentSlugsOf } from '../options'
import { reservedPathOwnerOf } from '../paths'
import {
  AUTOMATIC_CONTEXT,
  keepOrigin,
  normalizeFrom,
  REDIRECTS_SLUG,
} from '../redirects/rules'
import { registerAfterPlugins } from '../registry'
import { searchableOf } from '../search/registry'
import { linkTargetsOf, type ContentSlugs } from '../slugs'
import { tr } from '../translations/labels'
import { revalidateRedirects } from './revalidate-redirects'

/**
 * A `from` is stored once, without a locale prefix, and matched against the
 * path of a request in any language. An editor who
 * types `/en/visit` has written `/visit`.
 */
const storeUnprefixed: FieldHook = ({ req, value }) => {
  if (typeof value !== 'string') return value
  const { localization } = req.payload.config
  return normalizeFrom(value, localization ? localization.localeCodes : [])
}

/**
 * A rule may send visitors to any collection with an address: the ones
 * registered as searchable, each of which says where a document of it
 * lives. The registry fills as the plugin list runs,
 * so the relationship is widened once every plugin has.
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
    const addressed = searchableOf(config)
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

/** The plugin, its own collections the pages and posts under the site's slugs. */
const pluginFor = (slugs: ContentSlugs): Plugin =>
  redirectsPlugin({
    collections: linkTargetsOf(slugs),
    // 307 and 308 only, as Next redirects: both keep the request's method.
    redirectTypes: ['307', '308'],
    overrides: {
      // The plugin names `read` and nothing else, and what Payload answers for
      // an operation a collection does not name is "any signed-in user": on
      // a site whose users are its members, every account holder. A redirect sends visitors
      // wherever it says, so writing one is an editor's.
      access: {
        create: canRedirects,
        delete: canRedirects,
        read: anyone,
        update: canRedirects,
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
                // A redirect from a module's path would hijack the module,
                // when a person writes it. A rule a move leaves behind stands
                // where the moved document stood, which may be inside its own
                // module's segment (a post that changed kind); the
                // route there answers nothing for the old slug and hands the
                // visitor to the rule.
                validate: ((value, { req }) => {
                  if (!value || req.context?.[AUTOMATIC_CONTEXT]) return true
                  const owner = reservedPathOwnerOf(req.payload, value)
                  return owner
                    ? `"${value}" is reserved by the ${owner} module and cannot be used as a site path.`
                    : true
                }) satisfies Validate<string>,
                hooks: { beforeValidate: [storeUnprefixed] },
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
          // Who made it: the plugin, following a
          // moved page, creates, changes and deletes only its own; a
          // person's rule is never swept, and refuses a page the address.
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
        beforeChange: [keepOrigin],
      },
      // Payload 4 versions every collection unless told otherwise; a
      // redirect rule has no draft/publish
      // workflow; nothing here benefits from version history.
      versions: false,
    },
  })

export const redirects: Plugin = async (config) => {
  const installed = await destinationsFromRegistry(
    await pluginFor(contentSlugsOf(config))(config),
  )
  return {
    ...installed,
    collections: staffOnlyAuthorshipOf(installed.collections, [REDIRECTS_SLUG]),
  }
}
