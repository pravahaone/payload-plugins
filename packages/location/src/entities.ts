import type { Payload, PayloadRequest } from 'payload'

import { addressLines } from '@pravahaone/payload-fields/address'
import { bytesOf } from '@pravahaone/payload-fields/data-url'
import { isEncrypted } from '@pravahaone/payload-fields/encrypted'
import { formatMessage } from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'

import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from './slugs'
import type { LegalEntity, Location } from './types'

/** The main location, or `null` on a site with no location yet. */
export const mainLocationOf = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<Location | null> => {
  const { docs } = await payload.find({
    collection: LOCATIONS_SLUG,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    ...(req ? { req } : {}),
    where: { main: { equals: true } },
  })
  return (docs[0] as Location | undefined) ?? null
}

/**
 * The legal entity a location belongs to: its own, or, when it names none,
 * the main location's. `null` when neither names one; a caller that prints
 * a legal identity decides what that means (the letter endpoint refuses).
 * `location` is an id or a document; `depth: 1` brings the signature's media.
 */
export const legalEntityOf = async (
  payload: Payload,
  location: unknown,
  {
    depth = 0,
    locale,
    req,
  }: { depth?: number; locale?: string; req?: PayloadRequest } = {},
): Promise<LegalEntity | null> => {
  const locationId = idOf(location)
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
    idOf((own as Location | null)?.legalEntity) ??
    idOf((await mainLocationOf(payload, req))?.legalEntity)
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
 * Every location's legal entity at once, by the same rule as
 * `legalEntityOf`: for a caller that sorts many records (a year of donations)
 * by the entity that received them. `entityIdOf(null)` is the main
 * location's.
 */
export const legalEntitiesByLocation = async (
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
  const fallback = idOf(main?.legalEntity)
  const byLocation = new Map(
    locations.map((location) => [
      String(location.id),
      idOf(location.legalEntity) ?? fallback,
    ]),
  )
  return {
    entityIdOf: (location) => {
      const id = idOf(location)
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
export const revenueLocationSlug = async (
  payload: Payload,
  location?: unknown,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  try {
    if (location && typeof location === 'object' && 'slug' in location) {
      return (location as Location).slug ?? undefined
    }
    const id = idOf(location)
    const place = id
      ? ((await payload.findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          id,
          overrideAccess: true,
          ...(req ? { req } : {}),
        })) as Location)
      : await mainLocationOf(payload, req)
    return place?.slug ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Who the organization is, for the platform's own sentences: the main
 * location's legal entity, its legal name and its mailing address as lines.
 * Nothing where no entity is on file, and the sentence is then not said.
 */
export const organizationIdentity = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<null | { addressLines?: string[]; name?: string }> => {
  const entity = await legalEntityOf(payload, null, { req })
  if (!entity) return null
  return {
    addressLines: entity.mailingAddress
      ? addressLines(entity.mailingAddress)
      : [],
    name: entity.legalName,
  }
}

type TaxWords = (typeof import('../messages/en.json'))['location']['taxStatus']

const TAX_WORDS: Record<string, () => Promise<{ default: unknown }>> = {
  bn: () => import('../messages/bn.json', { with: { type: 'json' } }),
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
  fr: () => import('../messages/fr.json', { with: { type: 'json' } }),
  hi: () => import('../messages/hi.json', { with: { type: 'json' } }),
  ta: () => import('../messages/ta.json', { with: { type: 'json' } }),
  te: () => import('../messages/te.json', { with: { type: 'json' } }),
}

const taxWords = async (locale: string): Promise<TaxWords> =>
  (
    (await (TAX_WORDS[locale] ?? TAX_WORDS.en!)()).default as {
      location: { taxStatus: TaxWords }
    }
  ).location.taxStatus

/**
 * What a legal entity says of its tax status to a reader: its own sentence where it wrote one, else the plugin's wording of a
 * status it knows, in the reader's language, else nothing. The entity is
 * read in the reader's locale for its own sentence to be theirs.
 */
export const taxStatementOf = async (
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
      ? { taxId, legalName: entity.legalName }
      : { legalName: entity.legalName },
  )
}

/** The 501(c)(3) acknowledgment a receipt prints where the entity wrote none. */
export const US_501C3_ACKNOWLEDGMENT =
  'No goods or services were provided in exchange for these contributions.'
export const US_501C3_RELIGIOUS_ACKNOWLEDGMENT =
  'No goods or services were provided in exchange for these contributions, except for intangible religious benefits, if any.'

/**
 * What a receipt and an annual letter say of goods or services given in
 * return: the entity's own sentence, else the 501(c)(3) one where that is
 * its status, else nothing. English, like the letter.
 */
export const acknowledgmentOf = (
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
 * A legal entity's signature image, for a document composed on the server
 * (a letter's stamp), read alone, by `select`, with access overridden.
 * Empty where the entity has none; an entity that is gone, or a signature
 * stored but opened by no key (a copy of the data without its keys),
 * throws for the caller to log.
 */
export const signatureImage = async (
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
  const file = bytesOf(signature)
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
