import type { Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/server'
import { getId } from '@pravahaone/shared'

import english from '../../messages/receipt/en.json' with { type: 'json' }
import { getDonationMessages, type DonationMessages } from '../messages'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import type { LegalEntity, Location } from '../types.fallback'

/** Returns the main location, or `null` when there is no location yet. */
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
 * none, the main location's; `null` when neither names one. `location` is an
 * id or a document.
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
 * Returns every location's legal entity at once, by the rule of
 * `getLegalEntity`, for a caller that sorts many donations by legal entity.
 * `entityIdOf(null)` is the main location's.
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
 * Returns what a legal entity says of its tax status: its own sentence
 * where it wrote one, else `words`' wording of a status the plugin knows,
 * filled in for `locale`, else null.
 */
export const getTaxStatement = (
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
 * by {@link getTaxStatement} with the page strings of the reader's
 * language. The entity is read in that locale for its own sentence to be
 * the reader's.
 */
export const getLocalizedTaxStatement = async (
  entity: LegalEntity | null | undefined,
  locale: string,
): Promise<null | string> =>
  getTaxStatement(
    entity,
    locale,
    ((await getDonationMessages(locale)) as DonationMessages).donation
      .taxStatus,
  )

/**
 * Returns what a receipt and an annual letter say of goods or services
 * given in return: the entity's own sentence, else `words`' sentence for a
 * 501(c)(3), else null. English unless given the words of a receipt in
 * another language.
 */
export const getAcknowledgment = (
  entity: LegalEntity | null | undefined,
  words: (typeof english)['acknowledgment'] = english.acknowledgment,
): null | string => {
  const own = entity?.acknowledgment?.trim()
  if (own) return own
  if (entity?.taxStatus !== 'us-501c3') return null
  return entity.religiousBenefitsOnly ? words.us501c3Religious : words.us501c3
}
