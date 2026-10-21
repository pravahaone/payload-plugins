/**
 * The listing block's fetch, for a server-rendered component that sits in
 * a file client components also import. It loads nothing bound to Next
 * (the cache, the redirects), so a client bundle never reaches one.
 *
 * @packageDocumentation
 */
export {
  listingContext,
  listingItems,
  listingItemsOf,
  sortOf,
  toListingItem,
  whereOf,
} from '../blocks/listing/items'
