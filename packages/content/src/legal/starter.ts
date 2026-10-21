import type { Payload, RichTextAdapter, RichTextField } from 'payload'

import { LEGAL_FEATURE_BLOCK } from '../collections/legal-documents/legal-feature'
import { contentSlugsOf } from '../options'
import { slugOf } from '../slugs'
import { statedNow } from './check'
import { livePolicyFeatures } from './policy'
import { withValues } from './values'

/** A feature tag as Markdown writes it, `<legalFeature feature="texts"/>`. */
const FEATURE_TAG = new RegExp(
  `<${LEGAL_FEATURE_BLOCK}\\s+feature="([^"]+)"\\s*/>`,
  'g',
)

/**
 * Returns a legal document's body from Markdown, read by the body field's
 * own editor, so the tags, values and placeholders written in it come
 * through as its blocks.
 */
const legalBodyFromMarkdown = (payload: Payload, markdown: string): unknown => {
  const collection =
    payload.collections[slugOf(contentSlugsOf(payload), 'legalDocuments')]
  const field = collection?.config.flattenedFields.find(
    (candidate): candidate is RichTextField & { name: string } =>
      candidate.type === 'richText' && candidate.name === 'body',
  )
  // Sanitized: the editor is the adapter, its converters built from its
  // features.
  const fromMarkdown = (field?.editor as RichTextAdapter | undefined)
    ?.converters?.fromMarkdown
  if (!fromMarkdown) {
    throw new Error(
      'content: the legal documents body has no Markdown reader; its editor is not Lexical.',
    )
  }
  return fromMarkdown({ markdown })
}

/**
 * Returns a legal document's body from a starting text in Markdown, in
 * whatever language it is written: each line holding a feature tag kept
 * only where every feature it tags is switched on, each value a setting
 * decides filled from the configuration, and the app's own values as `own`
 * gives them, the rest left as the text has them (in brackets, to fill).
 * The plugin holds no starting texts; the app brings them.
 */
export const legalBodyFromStarter = async (
  payload: Payload,
  markdown: string,
  own: ReadonlyMap<string, string> = new Map(),
): Promise<unknown> => {
  const on = await livePolicyFeatures(payload)
  const kept = markdown
    .split('\n')
    .filter((line) =>
      [...line.matchAll(FEATURE_TAG)].every(([, feature]) => on.has(feature!)),
    )
    .join('\n')
  return withValues(
    legalBodyFromMarkdown(payload, kept),
    new Map([...own, ...(await statedNow(payload))]),
  )
}
