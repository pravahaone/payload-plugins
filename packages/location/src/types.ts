/*
 * Document types of the location module, resolved through Payload's
 * `GeneratedTypes` augmentation (shared's `ResolveDocument`): a site's own
 * generated types where it has them, `dev/payload-types.ts` inside this
 * package, and the untyped fallbacks below, carrying the fields the
 * module's code reads, in a site that has generated none. Types only.
 */
import type { JsonObject, TypeWithID } from 'payload'

import type { PostalAddressRow } from '@pravahaone/payload-fields/address'
import type { HoursRow } from '@pravahaone/payload-fields/hours'
import type { ResolveDocument } from '@pravahaone/shared/payload'

/** A document of a collection the site brings, untyped. */
type UntypedDocument = JsonObject & TypeWithID

/** The site's generated type for a collection, or the module's fallback where it has none. */
/** A row of `locations.phones`, as the header prints it. */
type LocationPhoneRow = {
  id?: null | string
  label?: null | string
  number?: null | string
}

/** A location as the module's code reads it, where nothing more is known. */
type LocationUntyped = UntypedDocument & {
  active?: boolean | null
  address?: PostalAddressRow | null
  alternateName?: null | string
  containedInPlace?: null | string
  hours?: HoursRow[] | null
  legalEntity?: LegalEntityUntyped | null | number | string
  main?: boolean | null
  name: string
  phones?: LocationPhoneRow[] | null
  slug?: null | string
  timeZone?: null | string
}

/** A legal entity as the module's code reads it, where nothing more is known. */
type LegalEntityUntyped = UntypedDocument & {
  acknowledgment?: null | string
  taxId?: null | string
  legalName: string
  mailingAddress?: PostalAddressRow | null
  religiousBenefitsOnly?: boolean | null
  signatoryName?: null | string
  signatoryTitle?: null | string
  taxStatement?: null | string
  taxStatus?: 'other' | 'us-501c3' | null
}

export type Location = ResolveDocument<'locations', LocationUntyped>

export type LegalEntity = ResolveDocument<'legal-entities', LegalEntityUntyped>

/** The documents of one related collection that name a location. */
export type RelatedDocuments = {
  collection: string
  items: { href: string; title: string }[]
  /** next-intl message key, from the collection's listable registration. */
  label: string
  /**
   * How many documents the visitor may read name the location; `items`
   * holds at most 50 of them, and leaves out any with no address.
   */
  totalDocs: number
}
