/**
 * The quote block's read, for a server-rendered component that sits in a
 * file client components also import. It loads nothing bound to Next,
 * so a client bundle never reaches one.
 *
 * @packageDocumentation
 */
import type { Payload } from 'payload'

import { getId } from '@pravahaone/shared'

import { getSaying, getSayingFromRecord, type Saying } from '../lib/saying'
import { getContentSlugMapFromConfig } from '../slugs'
import type { QuoteBlock as QuoteBlockProps } from '../types'

/**
 * Returns the saying a block holds, a picked record read again rather than
 * trusted as the page populated it: two levels deep, for who said it and
 * their portrait, and with the page's access and locale, so an unpublished
 * (unchecked) quote shows nothing. Words typed in the block are its own.
 */
export const getStoredSaying = async (
  payload: Payload,
  block: Pick<
    QuoteBlockProps,
    'attribution' | 'cite' | 'quote' | 'source' | 'text'
  >,
  locale: string,
): Promise<Saying | undefined> => {
  const id = getId(block.quote)
  if (id === undefined) return getSaying(block)
  const slugs = getContentSlugMapFromConfig(payload.config)
  const record = await payload.findByID({
    collection: slugs.quotes as never,
    depth: 2,
    disableErrors: true,
    id,
    locale: locale as never,
    overrideAccess: false,
    populate: {
      [slugs.biographies]: { link: true, name: true, portrait: true },
    } as never,
  })
  return getSayingFromRecord(record)
}
