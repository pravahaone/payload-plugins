/** A date and a time, as a message or a ticket writes one. */
const DATE_AND_TIME: Intl.DateTimeFormatOptions = {
  dateStyle: 'long',
  timeStyle: 'short',
}

type Style = NonNullable<Intl.DateTimeFormatOptions['dateStyle']>

/** The parts each date style writes, so a zone's name can sit beside them. */
const DATE_PARTS: Record<Style, Intl.DateTimeFormatOptions> = {
  full: { day: 'numeric', month: 'long', weekday: 'long', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  short: { day: 'numeric', month: 'numeric', year: '2-digit' },
}

/** The parts each time style writes. */
const TIME_PARTS: Record<Style, Intl.DateTimeFormatOptions> = {
  full: { hour: 'numeric', minute: '2-digit', second: '2-digit' },
  long: { hour: 'numeric', minute: '2-digit', second: '2-digit' },
  medium: { hour: 'numeric', minute: '2-digit', second: '2-digit' },
  short: { hour: 'numeric', minute: '2-digit' },
}

/**
 * The options as their parts, in the zone, with the zone's short name
 * beside any time: "7:00 PM CDT", or "GMT+5:30" where the zone has no
 * abbreviation. `Intl` refuses a zone name beside a
 * style, hence the parts. A day alone names no zone: it is the day it says.
 * Typed as the options given, which next-intl's narrower type then takes.
 */
export const zoneOptions = <Options extends Intl.DateTimeFormatOptions>(
  { dateStyle, timeStyle, ...parts }: Options,
  timeZone: string,
): Options => {
  const options = {
    ...(dateStyle ? DATE_PARTS[dateStyle] : {}),
    ...(timeStyle ? TIME_PARTS[timeStyle] : {}),
    ...parts,
    timeZone,
  }
  return (
    options.hour === undefined ? options : { timeZoneName: 'short', ...options }
  ) as Options
}

/**
 * A moment in the reader's language on a zone's clock, the zone named
 * beside any time: a place's zone for what happens there, the
 * site's for what has no place, the reader's for their own acts, so the
 * time reads the same wherever the page or the message was made. The zone
 * is always given: the renderer's own is no one's in particular.
 */
export const formatDateTime = (
  iso: string,
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = DATE_AND_TIME,
): string =>
  new Intl.DateTimeFormat(locale, zoneOptions(options, timeZone)).format(
    new Date(iso),
  )

/**
 * Formats a span as `formatDateTime` formats a moment, its shared parts and
 * the zone's name written once: "October 9, 2026, 7:00 – 9:00 PM CDT".
 */
export const formatDateTimeRange = (
  startIso: string,
  endIso: string,
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = DATE_AND_TIME,
): string =>
  new Intl.DateTimeFormat(locale, zoneOptions(options, timeZone)).formatRange(
    new Date(startIso),
    new Date(endIso),
  )
