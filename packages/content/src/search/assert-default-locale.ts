import { getTranslation } from '@payloadcms/translations'
import {
  APIError,
  traverseFields,
  type CollectionBeforeOperationHook,
  type Field,
  type PayloadRequest,
  type SanitizedCollectionConfig,
} from 'payload'

import { getDefaultLocale, isDefaultLocale } from '@pravahaone/shared/payload'

const hasLocalizedField = (fields: Field[]): boolean => {
  let found = false
  traverseFields({
    callback: ({ field }) => {
      found ||= 'localized' in field && Boolean(field.localized)
      return found
    },
    fields,
  })
  return found
}

/**
 * Rejects a create in a language other than the site's default, which serves
 * every document's address and would have no text of its own there. A create
 * in every language at once has to hold the default one's title. A duplicate
 * passes, since it copies every language, and so does a collection with no
 * text in each language.
 */
export const assertDefaultLocale: CollectionBeforeOperationHook = (asked) => {
  // Payload's type marks one operation of its union deprecated.
  const { args, collection, operation, req } = asked as unknown as {
    args: { data?: Record<string, unknown>; duplicateFromID?: number | string }
    collection: SanitizedCollectionConfig
    operation: string
    req: PayloadRequest
  }
  if (operation !== 'create' || !hasLocalizedField(collection.fields)) return
  const { data, duplicateFromID } = args
  if (duplicateFromID !== undefined && duplicateFromID !== null) return
  const code = getDefaultLocale(req.payload)
  const title = data?.[collection.admin.useAsTitle ?? '']
  const lacksDefaultTitle =
    req.locale === 'all' &&
    typeof title === 'object' &&
    !(title as null | Record<string, unknown>)?.[code]
  if (isDefaultLocale(req) && !lacksDefaultTitle) return

  // Where drafts autosave, the panel creates one to open its form, and an
  // error there leaves the page empty. It opens in the default language, as
  // Payload does where a person may not use the panel's language.
  if (req.server && req.pathname?.endsWith(`/${collection.slug}/create`))
    req.server.redirect(`${req.pathname}?locale=${code}`)

  const { localization } = req.payload.config
  const label =
    localization && localization.locales.find((each) => each.code === code)
  const language = label ? getTranslation(label.label, req.i18n) : code
  throw new APIError(
    req.t('content:createInDefaultLocale' as never, { language } as never),
    400,
    undefined,
    true,
  )
}
