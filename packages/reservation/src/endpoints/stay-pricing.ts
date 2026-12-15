import type { Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import { buildPublishedWhere } from '@pravahaone/shared/payload'

import { canStayWithoutCharge } from '../access/predicates'
import { resolveWaiver } from '../lib/waiver'
import { getReservationOptions } from '../options'
import { getStayHouses, type StayHouse } from '../server/houses'
import { resolveStayType } from '../server/stay-placement'

/**
 * The `GET /api/reservations/pricing?stayType=<id>` endpoint: the price of a
 * stay type (the named one when active, else the first active), for the request
 * forms to quote from. Only staff read stay types; the price is the one part a
 * guest needs. A guest who stays without charge gets no price, as the request
 * will quote them none.
 */
export const stayPricingEndpoint: Endpoint = {
  method: 'get',
  path: '/pricing',
  handler: async (req) => {
    const preferred = req.query?.stayType
    const stayType = await resolveStayType(
      req,
      typeof preferred === 'string' && preferred ? [preferred] : [],
    )
    return Response.json({
      pricing: canStayWithoutCharge(req) ? null : (stayType.pricing ?? null),
      stayType: { id: stayType.id, name: stayType.name },
    })
  },
}

/**
 * The `GET /api/reservations/houses` endpoint: the houses a guest may ask to
 * stay at, each with the stay types its rooms offer and their prices, for the
 * request form. A house with several types shows each, and its coordinator
 * chooses when confirming. A guest who stays without charge gets no prices.
 * Each type says whether a stay of it at the house asks for a waiver
 * (`asksWaiver`) and the waiver's page (`waiverSlug`), `null` where it has
 * none.
 */
export const stayHousesEndpoint: Endpoint = {
  method: 'get',
  path: '/houses',
  handler: async (req) => {
    const free = canStayWithoutCharge(req)
    const houses = await getStayHouses(req.payload, { req })
    // The waiver a stay of each type at each house asks for, by its page, so
    // the form can link the one the request accepts.
    const askedAt = (house: StayHouse, type: StayHouse['stayTypes'][number]) =>
      resolveWaiver({
        documents: [type.waiver, house.waiver],
        rules: [house.waiverRule, type.waiverRule],
      })
    const waiverIds = [
      ...new Set(
        houses.flatMap((house) =>
          house.stayTypes.flatMap(
            (type) => getId(askedAt(house, type)?.document) ?? [],
          ),
        ),
      ),
    ]
    const waivers =
      waiverIds.length === 0
        ? []
        : (
            await req.payload.find({
              collection: getReservationOptions(req.payload).slugMap
                .legalDocuments,
              depth: 0,
              limit: 0,
              overrideAccess: true,
              pagination: false,
              req,
              select: { slug: true },
              // A document never published has no page to link.
              where: {
                and: [
                  { id: { in: waiverIds } },
                  buildPublishedWhere(
                    req.payload,
                    getReservationOptions(req.payload).slugMap.legalDocuments,
                    req.locale,
                  ),
                ],
              },
            })
          ).docs
    // A collection named by an option is untyped, so its documents' `slug`
    // is narrowed below.
    const slugs = new Map(
      waivers.map((doc) => [String(doc.id), (doc as { slug?: unknown }).slug]),
    )
    const getWaiverSlug = (waiver: unknown) => {
      const slug = slugs.get(String(getId(waiver)))
      return typeof slug === 'string' ? slug : null
    }
    return Response.json({
      docs: houses.map((house) => ({
        id: house.id,
        name: house.name,
        timezone: house.timezone,
        stayTypes: house.stayTypes.map((type) => {
          const asked = askedAt(house, type)
          return {
            asksWaiver: Boolean(asked),
            id: type.id,
            name: type.name,
            pricing: free ? null : (type.pricing ?? null),
            waiverSlug: asked ? getWaiverSlug(asked.document) : null,
          }
        }),
      })),
    })
  },
}
