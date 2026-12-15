import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { canConfirmStays, getPermissionScope } from '../src/access/predicates'
import {
  reservationOptionsStore,
  resolveReservationOptions,
  type ReservationAccess,
} from '../src/options'

/**
 * Returns a request whose app answers `confirmStays` and `coordinateStaysAt`
 * with `answer`.
 */
const buildRequest = (answer: unknown) => {
  const config = { custom: {} } as unknown as Config
  const answering = () => answer as boolean
  const access = {
    confirmStays: answering,
    coordinateStaysAt: answering,
  } as Partial<ReservationAccess> as ReservationAccess
  reservationOptionsStore.remember(
    config,
    resolveReservationOptions({ access }),
  )
  return { payload: { config }, user: { id: 1 } } as never
}

describe("an app's permission", () => {
  it('answered by location may answer a list of locations', () => {
    expect(
      getPermissionScope(buildRequest([1, 2]), 'coordinateStaysAt'),
    ).toEqual(['1', '2'])
    expect(getPermissionScope(buildRequest(true), 'coordinateStaysAt')).toBe(
      true,
    )
  })

  it('answered by location is refused anything else, naming what it answered', () => {
    expect(() =>
      getPermissionScope(
        buildRequest(Promise.resolve(true)),
        'coordinateStaysAt',
      ),
    ).toThrow(
      'reservation: `coordinateStaysAt` must answer true, false or a list of locations at once, not a promise.',
    )
    expect(() =>
      getPermissionScope(
        buildRequest({ id: { equals: 1 } }),
        'coordinateStaysAt',
      ),
    ).toThrow(
      'reservation: `coordinateStaysAt` must answer true, false or a list of locations at once, not object.',
    )
  })

  it('not answered by location is refused a promise or a list', () => {
    expect(() => canConfirmStays(buildRequest(Promise.resolve(true)))).toThrow(
      'reservation: `confirmStays` must answer true or false at once, not a promise.',
    )
    expect(() => canConfirmStays(buildRequest(['1']))).toThrow(
      'reservation: `confirmStays` must answer true or false at once, not object.',
    )
    expect(canConfirmStays(buildRequest(false))).toBe(false)
  })
})
