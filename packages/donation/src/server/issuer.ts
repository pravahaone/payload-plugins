import { readFile } from 'node:fs/promises'

import type { Payload, PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'

import { donationOptions } from '../options'
import { LEGAL_ENTITIES_SLUG } from '../slugs'
import type { LegalEntity, Location } from '../types.fallback'
import { readLegalEntitiesByLocation, readLegalEntity } from './places'

/*
 * Who issues a receipt: with the location plugin, the
 * legal entity of the donation's location, by that plugin's rule; without
 * it, the site's `receipt.issuer`, the one entity there is.
 */

/** The id the site's own issuer goes by, on an annual letter's code and the account page. */
const ISSUER_ID = 'issuer'

const ownIssuer = (payload: Payload): LegalEntity | null => {
  const issuer = donationOptions(payload).issuer
  // Its signature is a file on disk, which `readSignature` reads.
  return issuer ? { ...issuer, id: ISSUER_ID, signature: null } : null
}

type Reading = { depth?: number; locale?: string; req?: PayloadRequest }

/** The legal entity that issues the receipts of a location's donations; `null` where none is on file. */
export const readIssuer = async (
  payload: Payload,
  location: unknown,
  reading: Reading = {},
): Promise<LegalEntity | null> =>
  donationOptions(payload).places
    ? readLegalEntity(payload, location, reading)
    : ownIssuer(payload)

/** A legal entity by its id, as a donation or an annual letter names one; `null` for an id that names none. */
export const readIssuerById = async (
  payload: Payload,
  id: number | string,
  { depth = 0, locale, req }: Reading = {},
): Promise<LegalEntity | null> => {
  if (!donationOptions(payload).places) {
    return String(id) === ISSUER_ID ? ownIssuer(payload) : null
  }
  return (await payload
    .findByID({
      collection: LEGAL_ENTITIES_SLUG,
      // The signature is read alone, where a document is stamped.
      select: { signature: false },
      depth,
      id,
      // Its own tax statement is per language; nothing else of it is.
      ...(locale ? { locale: locale as never } : {}),
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as LegalEntity | null
}

/**
 * Every issuer, the locations, and which issuer receives each location's
 * donations (`entityIdOf`, the main location's for `null`), for a caller
 * that sorts many donations by issuer.
 */
export const readIssuersByLocation = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<{
  entities: LegalEntity[]
  entityIdOf: (location: unknown) => null | string
  locations: Location[]
}> => {
  if (!donationOptions(payload).places) {
    const issuer = ownIssuer(payload)
    return {
      entities: issuer ? [issuer] : [],
      entityIdOf: () => (issuer ? ISSUER_ID : null),
      locations: [],
    }
  }
  const [{ entityIdOf, locations }, { docs }] = await Promise.all([
    readLegalEntitiesByLocation(payload, req),
    payload.find({
      collection: LEGAL_ENTITIES_SLUG,
      // The signature is read alone, where a document is stamped.
      select: { signature: false },
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      req,
    }),
  ])
  return { entities: docs as LegalEntity[], entityIdOf, locations }
}

/**
 * Returns an issuer's signature image, for a letter's stamp: the legal
 * entity's field, read alone, or the `receipt.issuer.signature` file. Empty
 * where there is none. Throws, for the caller to log, for an entity that is
 * gone, a signature no encryption key opens, or a file that cannot be read.
 */
export const readSignature = async (
  payload: Payload,
  entity: LegalEntity | null,
): Promise<Buffer> => {
  if (!donationOptions(payload).places) {
    const file = entity && donationOptions(payload).issuer?.signature
    return file ? readFile(file) : Buffer.alloc(0)
  }
  const id = idOf(entity)
  if (!id) return Buffer.alloc(0)
  const { signature } = (await payload.findByID({
    collection: LEGAL_ENTITIES_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    select: { signature: true },
  })) as LegalEntity
  // The location plugin's data URL, decoded here: this plugin never imports
  // the location plugin, whose field checked it on save.
  const base64 = signature?.match(/^data:image\/[a-z]+;base64,(.+)$/)?.[1]
  if (base64) return Buffer.from(base64, 'base64')
  const stored = await payload.db.findOne<LegalEntity>({
    collection: LEGAL_ENTITIES_SLUG,
    select: { signature: true },
    where: { id: { equals: id } },
  })
  if (typeof stored?.signature === 'string') {
    throw new Error(
      `${LEGAL_ENTITIES_SLUG}: no encryption key opens the signature of ${String(id)}`,
    )
  }
  return Buffer.alloc(0)
}
