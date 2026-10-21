// The quote block's read, published on its own (`./server/saying`) as the
// listing's is: the block is server-rendered but sits in the sections'
// barrel beside client components, and this entry carries no Next-bound
// module, so a client bundle that imports the barrel never reaches one.
import type { Payload } from 'payload'

import { idOf } from '@pravahaone/shared'

import { sayingOf, sayingOfRecord, type Saying } from '../lib/saying'
import { keptSlugsOf } from '../slugs'
import type { QuoteBlock as QuoteBlockProps } from '../types'

/**
 * The saying a block holds, a picked record read again rather than trusted
 * as the page populated it: two levels deep, for who said it and their
 * portrait, with only what a saying shows of them, and with the page's
 * access and language, so a quote not yet published (not yet checked)
 * shows nothing. Words typed in the block are its own.
 */
export const readSaying = async (
  payload: Payload,
  block: Pick<
    QuoteBlockProps,
    'attribution' | 'cite' | 'quote' | 'source' | 'text'
  >,
  locale: string,
): Promise<Saying | undefined> => {
  const id = idOf(block.quote)
  if (id === undefined) return sayingOf(block)
  const slugs = keptSlugsOf(payload.config)
  const record = await payload.findByID({
    collection: slugs.quotes as never,
    depth: 2,
    disableErrors: true,
    fallbackLocale: (payload.config.localization
      ? payload.config.localization.defaultLocale
      : 'en') as never,
    id,
    locale: locale as never,
    overrideAccess: false,
    populate: {
      [slugs.biographies]: { link: true, name: true, portrait: true },
    } as never,
  })
  return sayingOfRecord(record)
}
