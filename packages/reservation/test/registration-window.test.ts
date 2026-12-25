import { describe, expect, it } from 'vitest'

import { isWithinRegistrationWindow } from '../src/lib'
import { isRegistrationOpen } from '../src/server/registration-placement'

const OPENS = '2027-02-01T09:00:00.000Z'
const CLOSES = '2027-03-01T09:00:00.000Z'
const at = (instant: string) => Date.parse(instant)

describe('the window an event takes registrations in', () => {
  const event = {
    registrationClosesAt: CLOSES,
    registrationOpen: true,
    registrationOpensAt: OPENS,
  }

  it('opens at its opening time and closes at its closing time', () => {
    expect(isWithinRegistrationWindow(event, at(OPENS) - 1)).toBe(false)
    expect(isWithinRegistrationWindow(event, at(OPENS))).toBe(true)
    expect(isWithinRegistrationWindow(event, at(CLOSES) - 1)).toBe(true)
    expect(isWithinRegistrationWindow(event, at(CLOSES))).toBe(false)
  })

  it('stays closed while the switch is off, whatever the dates', () => {
    expect(
      isWithinRegistrationWindow(
        { ...event, registrationOpen: false },
        at(OPENS) + 1,
      ),
    ).toBe(false)
  })

  it('is the switch alone where no date is set', () => {
    expect(isWithinRegistrationWindow({ registrationOpen: true }, 0)).toBe(true)
    expect(isWithinRegistrationWindow({}, 0)).toBe(true)
  })

  it('holds a request before the opening time to it', () => {
    const later = new Date(Date.now() + 86_400_000).toISOString()
    const session = {
      endTime: new Date(Date.now() + 9 * 86_400_000).toISOString(),
      id: 's1',
      startTime: new Date(Date.now() + 8 * 86_400_000).toISOString(),
    }
    const upcoming = { registrationOpen: true, sessions: [session] } as never
    expect(isRegistrationOpen(upcoming)).toBe(true)
    expect(
      isRegistrationOpen({
        ...(upcoming as object),
        registrationOpensAt: later,
      } as never),
    ).toBe(false)
  })
})
