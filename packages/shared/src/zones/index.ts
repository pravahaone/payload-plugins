/**
 * A day and a clock time in a time zone, on `@date-fns/tz`'s `TZDate`. That
 * library is this entry's optional peer, so a plugin that keeps no clock
 * times does without it.
 *
 * @packageDocumentation
 */
export {
  getDayInZone,
  getInstantInZone,
  toZonedTime,
  changeZoneKeepingClock,
} from './zone-clock'
