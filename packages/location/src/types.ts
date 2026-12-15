import type { JsonObject, TypeWithID } from 'payload'

import type { PostalAddressRow } from '@pravahaone/payload-fields/address'
import type { HoursRow } from '@pravahaone/payload-fields/hours'
import type { ResolveDocument } from '@pravahaone/shared/payload'

/** A document with only its id typed. */
type UntypedDocument = JsonObject & TypeWithID

/** A row of `locations.phones`, as the location header block prints it. */
type LocationPhoneRow = {
  id?: null | string
  label?: null | string
  number?: null | string
}

/** A location as the plugin reads it, for an app with no generated types. */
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
  timezone?: null | string
}

/**
 * A legal entity as the plugin's code reads it, for an app with no generated
 * types.
 */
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

/**
 * A `locations` document: the app's generated type where Payload's
 * `GeneratedTypes` has one, else the fields the plugin's code reads.
 */
export type Location = ResolveDocument<'locations', LocationUntyped>

/**
 * A `legal-entities` document: the app's generated type where Payload's
 * `GeneratedTypes` has one, else the fields the plugin's code reads.
 */
export type LegalEntity = ResolveDocument<'legal-entities', LegalEntityUntyped>

/** The documents of one related collection that name a location. */
export type RelatedDocuments = {
  collection: string
  items: { href: string; title: string }[]
  /** The next-intl key of the collection's label, from its listing entry. */
  label: string
  /**
   * How many documents that the visitor may read name the location. `items`
   * holds at most 50 of them, and leaves out any with no link.
   */
  totalDocs: number
}
