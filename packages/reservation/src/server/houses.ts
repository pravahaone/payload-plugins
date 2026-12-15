import type { Payload, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'

import { LOCATIONS_SLUG, STAY_ROOMS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { StayRoom, StayType } from '../types'
import { getLocationTimezone } from './time-zone'

/**
 * A house (a location that takes stays), with the stay types its rooms offer
 * and its waiver rule and document.
 */
export type StayHouse = {
  id: number | string
  name: string
  /** The house's time zone, which a stay's nights are counted in. */
  timezone: string
  stayTypes: StayType[]
  waiver?: unknown
  waiverRule?: null | string
}

const ids = (values: readonly unknown[]): string[] =>
  values
    .map((value) => getId(value))
    .filter((id): id is number | string => id !== undefined)
    .map(String)

/**
 * Returns the houses a guest may ask to stay at: each active location with an
 * active room that offers an active stay type, with those types, sorted by
 * name. A stay's price is its type's; where a house offers more than one, its
 * coordinator chooses when confirming. Read with `overrideAccess`, since only
 * staff read stay types and rooms, and a guest learns only a house's name and
 * prices.
 */
export const getStayHouses = async (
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
    const house = String(getId(room.location))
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
      timezone: getLocationTimezone(payload, location),
      waiver: location.waiver,
      waiverRule: location.waiverRule,
      stayTypes: (types.docs as StayType[]).filter((type) =>
        offered.get(String(location.id))?.has(String(type.id)),
      ),
    }))
    .filter((house) => house.stayTypes.length > 0)
}
