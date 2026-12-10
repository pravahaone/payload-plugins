import type { Payload, PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'

import { LOCATIONS_SLUG, STAY_ROOMS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { StayRoom, StayType } from '../types'
import { placeZone } from './time-zone'

/** A house that takes stays, with the stay types its rooms offer and its waiver rule and document. */
export type StayHouse = {
  id: number | string
  name: string
  /** The zone the house keeps, whose calendar a stay's nights are on. */
  timeZone: string
  stayTypes: StayType[]
  waiver?: unknown
  waiverRule?: null | string
}

const ids = (values: readonly unknown[]): string[] =>
  values
    .map((value) => idOf(value))
    .filter((id): id is number | string => id !== undefined)
    .map(String)

/**
 * The houses a guest may ask to stay at: each active location with an
 * active room that offers an active stay type, with those types, by name.
 * A stay's price is its type's, so a house's types are what it charges;
 * where a house offers more than one, its coordinator settles which when
 * confirming. Read past access: stay types and rooms are staff's, and what
 * a guest learns is a house's name and its prices.
 */
export const housesTakingStays = async (
  payload: Payload,
  {
    locationId,
    req,
  }: { locationId?: number | string; req?: PayloadRequest } = {},
): Promise<StayHouse[]> => {
  const rooms = await payload.find({
    collection: STAY_ROOMS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    ...(req ? { req } : {}),
    where: {
      and: [
        { active: { equals: true } },
        ...(locationId === undefined
          ? []
          : [{ location: { equals: locationId } }]),
      ],
    },
  })
  const offered = new Map<string, Set<string>>()
  for (const room of rooms.docs as StayRoom[]) {
    const house = String(idOf(room.location))
    const set = offered.get(house) ?? new Set<string>()
    for (const id of ids(room.services ?? [])) set.add(id)
    offered.set(house, set)
  }
  const typeIds = [...new Set([...offered.values()].flatMap((set) => [...set]))]
  if (typeIds.length === 0) return []
  const [types, locations] = await Promise.all([
    payload.find({
      collection: STAY_TYPES_SLUG,
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      ...(req ? { req } : {}),
      sort: 'name',
      where: { active: { equals: true }, id: { in: typeIds } },
    }),
    payload.find({
      collection: LOCATIONS_SLUG,
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      ...(req ? { req } : {}),
      sort: 'name',
      where: { active: { equals: true }, id: { in: [...offered.keys()] } },
    }),
  ])
  return (
    locations.docs as ({ id: number | string; name: string } & Pick<
      StayHouse,
      'waiver' | 'waiverRule'
    >)[]
  )
    .map((location) => ({
      id: location.id,
      name: location.name,
      timeZone: placeZone(payload, location),
      waiver: location.waiver,
      waiverRule: location.waiverRule,
      stayTypes: (types.docs as StayType[]).filter((type) =>
        offered.get(String(location.id))?.has(String(type.id)),
      ),
    }))
    .filter((house) => house.stayTypes.length > 0)
}
