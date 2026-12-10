import type { Endpoint } from 'payload'

import { idOf } from '@pravahaone/shared'
import { publishedWhere } from '@pravahaone/shared/payload'

import { stayWithoutCharge } from '../access/predicates'
import { askedWaiver } from '../lib/waiver'
import { reservationOptions } from '../options'
import { housesTakingStays, type StayHouse } from '../server/houses'
import { resolveStayType } from '../server/stay-placement'

/**
 * `GET /api/reservations/pricing?stayType=<id>`: the price of a stay type
 * (the one named when active, else the first active), for the request
 * forms to quote from. Stay types themselves are staff's to read; the
 * price is the one part a guest needs. A signed-in guest who stays without
 * charge is answered no price, as the request will quote them.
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
      pricing: stayWithoutCharge(req) ? null : (stayType.pricing ?? null),
      stayType: { id: stayType.id, name: stayType.name },
    })
  },
}

/**
 * `GET /api/reservations/houses`: the houses a guest may ask to stay at,
 * each with the stay types its rooms offer and their prices, for the
 * request form to list and quote from. A house with one type is quoted
 * that price; one with several shows each, and its coordinator settles
 * which when confirming. A signed-in guest who stays without charge is
 * answered no prices, as the request will quote them. Each type says
 * whether a stay of it at the house asks a waiver (`asksWaiver`) and the
 * page it is published at (`waiverSlug`), `null` where it has none.
 */
export const stayHousesEndpoint: Endpoint = {
  method: 'get',
  path: '/houses',
  handler: async (req) => {
    const free = stayWithoutCharge(req)
    const houses = await housesTakingStays(req.payload, { req })
    // The waiver a stay of each type at each house asks for, by its page, so
    // the form can link the one the request accepts.
    const askedAt = (house: StayHouse, type: StayHouse['stayTypes'][number]) =>
      askedWaiver({
        documents: [type.waiver, house.waiver],
        rules: [house.waiverRule, type.waiverRule],
      })
    const waiverIds = [
      ...new Set(
        houses.flatMap((house) =>
          house.stayTypes.flatMap(
            (type) => idOf(askedAt(house, type)?.document) ?? [],
          ),
        ),
      ),
    ]
    const waivers =
      waiverIds.length === 0
        ? []
        : (
            await req.payload.find({
              collection: reservationOptions(req.payload).slugs.legalDocuments,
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
                  publishedWhere(
                    req.payload,
                    reservationOptions(req.payload).slugs.legalDocuments,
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
    const slugOf = (waiver: unknown) => {
      const slug = slugs.get(String(idOf(waiver)))
      return typeof slug === 'string' ? slug : null
    }
    return Response.json({
      docs: houses.map((house) => ({
        id: house.id,
        name: house.name,
        timeZone: house.timeZone,
        stayTypes: house.stayTypes.map((type) => {
          const asked = askedAt(house, type)
          return {
            asksWaiver: Boolean(asked),
            id: type.id,
            name: type.name,
            pricing: free ? null : (type.pricing ?? null),
            waiverSlug: asked ? slugOf(asked.document) : null,
          }
        }),
      })),
    })
  },
}
