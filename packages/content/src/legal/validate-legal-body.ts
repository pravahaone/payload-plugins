import { isolateObjectProperty, type RichTextFieldValidation } from 'payload'
import { richText } from 'payload/shared'

import { formatUnfinishedFindings, type LegalT } from './findings'
import { splitByLocale, getUnfinished, type Unfinished } from './values'

/**
 * Returns every other language's latest text, where the save publishes all
 * of them (the admin's "Publish all locales", or a save in every language
 * at once); none where it publishes the one being saved.
 */
const otherLanguages = async (
  options: Parameters<RichTextFieldValidation>[1],
  saved: readonly string[],
): Promise<[string, unknown][]> => {
  const { collectionSlug, id, req } = options
  const everyLanguage =
    String(req.query?.publishAllLocales) === 'true' || req.locale === 'all'
  if (!everyLanguage || id === undefined || !collectionSlug) return []
  const latest = await req.payload.findByID({
    collection: collectionSlug as 'legal-documents',
    depth: 0,
    draft: true,
    id,
    locale: 'all',
    overrideAccess: true,
    // The save's transaction, with a locale of its own: a read in every
    // language would otherwise set the save's to all of them.
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: { body: true },
  })
  return splitByLocale(latest.body).filter(
    ([language, body]) => !saved.includes(language) && Boolean(body),
  )
}

/**
 * Validates a legal document's body: Payload's own validation, and before
 * it a refusal to publish a text that still holds a placeholder or a value
 * empty or in brackets. Payload validates only what is published (a draft
 * saves as it is) and publishes one language at a time unless asked for
 * all, so the texts checked are those the save publishes.
 */
export const validateLegalBody: RichTextFieldValidation = async (
  value,
  options,
) => {
  const { req } = options
  // A save in every language holds each language's text; any other, the
  // one language it is made in.
  const saved = splitByLocale(value).map(
    ([language, body]): [string, unknown] => [
      language || (req.locale && req.locale !== 'all' ? req.locale : ''),
      body,
    ],
  )
  const found = [
    ...saved,
    ...(await otherLanguages(
      options,
      saved.map(([language]) => language),
    )),
  ].map(([language, body]): [string, Unfinished] => [
    language,
    getUnfinished(body),
  ])
  const unfinished = found.filter(
    ([, { placeholder, unfilled }]) => placeholder || unfilled.length > 0,
  )
  if (unfinished.length === 0) return richText(value, options)
  const t = req.t as unknown as LegalT
  return t('content:legal.publishRefused', {
    reasons: formatUnfinishedFindings(t, {
      locales: found.map(([language]) => language),
      unfinished: {
        locales: unfinished.map(([language]) => language),
        placeholder: unfinished.some(([, { placeholder }]) => placeholder),
        unfilled: [
          ...new Set(unfinished.flatMap(([, { unfilled }]) => unfilled)),
        ],
      },
    }).join(' '),
  })
}
