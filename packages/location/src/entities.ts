import type { Payload, PayloadRequest } from 'payload'

import { formatPostalAddressLines } from '@pravahaone/payload-fields/address'
import { decodeDataURL } from '@pravahaone/payload-fields/data-url'
import { isEncrypted } from '@pravahaone/payload-fields/encrypted'
import { formatMessage } from '@pravahaone/payload-messaging/server'
import { getId } from '@pravahaone/shared'

import { getLocationMessages, type LocationMessages } from './messages'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from './slugs'
import type { LegalEntity, Location } from './types'

/**
 * Returns the main location, or null when there is no location yet. Reads
 * with `overrideAccess`, so the main location is found even when inactive.
 */
export const getMainLocation = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<Location | null> => {
  return (await payload.findOne({
    collection: LOCATIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
    where: { main: { equals: true } },
  })) as Location | null
}

/**
 * Returns the legal entity a location belongs to: its own, or, when it names
 * none, the main location's; null when neither names one. `location` is an
 * id, a document or null. Reads with `overrideAccess`, inactive locations
 * included. The signature is left out; read it with
 * {@link getSignatureImage}.
 */
export const getLegalEntity = async (
  payload: Payload,
  location: unknown,
  {
    depth = 0,
    locale,
    req,
  }: { depth?: number; locale?: string; req?: PayloadRequest } = {},
): Promise<LegalEntity | null> => {
  const locationId = getId(location)
  const own = locationId
    ? await payload
        .findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          id: locationId,
          overrideAccess: true,
          ...(req ? { req } : {}),
        })
        .catch(() => null)
    : null
  const entityId =
    getId((own as Location | null)?.legalEntity) ??
    getId((await getMainLocation(payload, req))?.legalEntity)
  if (!entityId) return null
  return (await payload
    .findByID({
      collection: LEGAL_ENTITIES_SLUG,
      // The signature is read alone, where a document is stamped.
      select: { signature: false },
      depth,
      id: entityId,
      overrideAccess: true,
      // The entity's own tax statement is per language; everything else
      // about it is not.
      ...(locale ? { locale: locale as never } : {}),
      ...(req ? { req } : {}),
    })
    .catch(() => null)) as LegalEntity | null
}

/**
 * Returns every location, and a function that gives a location's legal
 * entity id by the rule of {@link getLegalEntity}, for a caller that sorts
 * many records by the entity that received them. Reads with
 * `overrideAccess`, inactive locations included. `entityIdOf(null)` is the
 * main location's.
 */
export const getLegalEntitiesByLocation = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<{
  entityIdOf: (location: unknown) => null | string
  locations: Location[]
}> => {
  const { docs } = await payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    ...(req ? { req } : {}),
  })
  const locations = docs as Location[]
  const main = locations.find((location) => location.main)
  const fallback = getId(main?.legalEntity)
  const byLocation = new Map(
    locations.map((location) => [
      String(location.id),
      getId(location.legalEntity) ?? fallback,
    ]),
  )
  return {
    entityIdOf: (location) => {
      const id = getId(location)
      const entity =
        id === undefined ? fallback : (byLocation.get(String(id)) ?? fallback)
      return entity === null || entity === undefined ? null : String(entity)
    },
    locations,
  }
}

/**
 * Returns the slug of the location a payment's revenue is counted for, for
 * the payment processor's metadata: the location given, or the main one
 * when none is, read with `overrideAccess`. Returns undefined, and never
 * throws, when it cannot be told, so that a missing label never stops a
 * payment.
 */
export const getRevenueLocationSlug = async (
  payload: Payload,
  location?: unknown,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  try {
    if (location && typeof location === 'object' && 'slug' in location) {
      return (location as Location).slug ?? undefined
    }
    const id = getId(location)
    const place = id
      ? ((await payload.findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          id,
          overrideAccess: true,
          ...(req ? { req } : {}),
        })) as Location)
      : await getMainLocation(payload, req)
    return place?.slug ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Returns the main location's legal entity's legal name and its mailing
 * address as lines, for a plugin's sentence about who the organization is;
 * null where no legal entity is on file.
 */
export const getOrganizationIdentity = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<null | { addressLines?: string[]; name?: string }> => {
  const entity = await getLegalEntity(payload, null, { req })
  if (!entity) return null
  return {
    addressLines: entity.mailingAddress
      ? formatPostalAddressLines(entity.mailingAddress)
      : [],
    name: entity.legalName,
  }
}

const taxWords = async (
  locale: string,
): Promise<LocationMessages['location']['taxStatus']> =>
  ((await getLocationMessages(locale)) as LocationMessages).location.taxStatus

/**
 * Returns what a legal entity says of its tax status: its own sentence where
 * it wrote one, else the plugin's wording of a status it knows in `locale`,
 * else null. Read the entity in the reader's locale, so that its own
 * sentence is in their language.
 */
export const getTaxStatement = async (
  entity: LegalEntity | null | undefined,
  locale: string,
): Promise<null | string> => {
  if (!entity) return null
  const own = entity.taxStatement?.trim()
  if (own) return own
  if (entity.taxStatus !== 'us-501c3') return null
  const words = await taxWords(locale)
  const taxId = entity.taxId?.trim()
  return formatMessage(
    locale,
    taxId ? words.us501c3WithEin : words.us501c3,
    taxId
      ? { legalName: entity.legalName, taxId }
      : { legalName: entity.legalName },
  )
}

/**
 * The 501(c)(3) acknowledgment a receipt prints where the entity wrote
 * none.
 */
export const US_501C3_ACKNOWLEDGMENT =
  'No goods or services were provided in exchange for these contributions.'
export const US_501C3_RELIGIOUS_ACKNOWLEDGMENT =
  'No goods or services were provided in exchange for these contributions, except for intangible religious benefits, if any.'

/**
 * Returns what a receipt says of goods or services given in return: the
 * entity's own sentence, else the 501(c)(3) one where that is its status,
 * else null. Not localized: the 501(c)(3) sentences are in English.
 */
export const getAcknowledgment = (
  entity: LegalEntity | null | undefined,
): null | string => {
  const own = entity?.acknowledgment?.trim()
  if (own) return own
  if (entity?.taxStatus !== 'us-501c3') return null
  return entity.religiousBenefitsOnly
    ? US_501C3_RELIGIOUS_ACKNOWLEDGMENT
    : US_501C3_ACKNOWLEDGMENT
}

/**
 * Returns a legal entity's signature image, for a document composed on the
 * server, read alone by `select` with `overrideAccess`. Returns an empty
 * buffer where the entity has none. Throws where the entity is gone, or
 * where no key decrypts the stored signature (a copy of the data without
 * its keys).
 */
export const getSignatureImage = async (
  payload: Payload,
  entity: LegalEntity | null,
): Promise<Buffer> => {
  const id = entity?.id
  if (id === undefined) return Buffer.alloc(0)
  const { signature } = await payload.findByID({
    collection: LEGAL_ENTITIES_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    select: { signature: true },
  })
  const file = decodeDataURL(signature)
  if (file) return file.bytes
  const stored = await payload.db.findOne<LegalEntity>({
    collection: LEGAL_ENTITIES_SLUG,
    select: { signature: true },
    where: { id: { equals: id } },
  })
  if (isEncrypted(stored?.signature)) {
    throw new Error(
      `${LEGAL_ENTITIES_SLUG}: no encryption key opens the signature of ${String(id)}`,
    )
  }
  return Buffer.alloc(0)
}
