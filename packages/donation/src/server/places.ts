import type { Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'

import english from '../../messages/receipt/en.json' with { type: 'json' }
import { donationMessages, type DonationMessages } from '../messages'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import type { LegalEntity, Location } from '../types.fallback'

/*
 * The location plugin's locations and legal entities as a receipt reads
 * them, by the plugin's fixed slugs and its rules: the plugin is
 * an optional peer, never imported.
 */

/** The main location, or `null` on a site with no location yet. */
export const readMainLocation = async (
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
 * The legal entity a location belongs to: its own, or, when it names none,
 * the main location's. `null` when neither names one; a caller that prints
 * a legal identity decides what that means. `location` is an id or a
 * document.
 */
export const readLegalEntity = async (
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
    idOf((await readMainLocation(payload, req))?.legalEntity)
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
 * `readLegalEntity`: for a caller that sorts many records (a year of
 * donations) by the entity that received them. `entityIdOf(null)` is the
 * main location's.
 */
export const readLegalEntitiesByLocation = async (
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
 * Returns what a legal entity says of its tax status: its own sentence
 * where it wrote one, else `words`' wording of a status the plugin knows,
 * filled in for `locale`, else null.
 */
export const taxStatementOf = (
  entity: LegalEntity | null | undefined,
  locale: string,
  words: DonationMessages['donation']['taxStatus'],
): null | string => {
  if (!entity) return null
  const own = entity.taxStatement?.trim()
  if (own) return own
  if (entity.taxStatus !== 'us-501c3') return null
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
 * Returns what a legal entity says of its tax status on the plugin's pages,
 * by {@link taxStatementOf} with the page strings of the reader's
 * language. The entity is read in that locale for its own sentence to be
 * the reader's.
 */
export const readTaxStatement = async (
  entity: LegalEntity | null | undefined,
  locale: string,
): Promise<null | string> =>
  taxStatementOf(
    entity,
    locale,
    ((await donationMessages(locale)) as DonationMessages).donation.taxStatus,
  )

/**
 * Returns what a receipt and an annual letter say of goods or services
 * given in return: the entity's own sentence, else `words`' sentence for a
 * 501(c)(3), else null. English unless given the words of a receipt in
 * another language.
 */
export const acknowledgmentOf = (
  entity: LegalEntity | null | undefined,
  words: (typeof english)['acknowledgment'] = english.acknowledgment,
): null | string => {
  const own = entity?.acknowledgment?.trim()
  if (own) return own
  if (entity?.taxStatus !== 'us-501c3') return null
  return entity.religiousBenefitsOnly ? words.us501c3Religious : words.us501c3
}
