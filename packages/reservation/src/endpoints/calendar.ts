import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getCalendar } from '../server/calendar'

const getQueryLocale = (req: PayloadRequest): string =>
  isSiteLocale(req.payload, req.query?.locale)
    ? req.query.locale
    : getDefaultLocale(req.payload)

const calendarResponse = (ics: string): Response =>
  new Response(ics, {
    headers: {
      'Cache-Control': 'public, max-age=600',
      'Content-Type': 'text/calendar; charset=utf-8',
    },
  })

/**
 * The `GET /api/events/calendar.ics` endpoint: the app's published events as a
 * calendar to subscribe to, or one location's with `?location=<slug>`. Public,
 * in the language `?locale=` names, and cached for at most ten minutes.
 */
export const siteCalendarEndpoint: Endpoint = {
  method: 'get',
  path: '/calendar.ics',
  handler: async (req) => {
    const location =
      typeof req.query?.location === 'string' && req.query.location
        ? req.query.location
        : undefined
    const calendar = await getCalendar(req.payload, {
      locale: getQueryLocale(req),
      location,
    })
    return calendarResponse(calendar.ics)
  },
}

/**
 * The `GET /api/events/:slug/calendar.ics` endpoint: one published event's
 * calendar file, for "Add to calendar" on its page. Public, as the page is; a
 * slug that is not a published event's answers 404.
 */
export const eventCalendarEndpoint: Endpoint = {
  method: 'get',
  path: '/:slug/calendar.ics',
  handler: async (req) => {
    const calendar = await getCalendar(req.payload, {
      event: (req.routeParams?.slug as string | undefined) ?? '',
      locale: getQueryLocale(req),
    })
    if (calendar.entries.length === 0) {
      // server-string: a calendar client fetches the file; no page shows it
      throw new APIError('Not a published event.', 404)
    }
    return calendarResponse(calendar.ics)
  },
}
