import type { Config, Field, SelectFieldSingleValidation } from 'payload'
import { defaultTimezones, select } from 'payload/shared'

import { canFieldLevel } from '../access'
import { tr } from '../translations/labels'

/**
 * The zones a site offers, as Payload's own date fields read them:
 * `admin.timezones`, else Payload's default list.
 */
const configTimeZones = (
  config: Config,
): {
  options: { label: string; value: string }[]
} => {
  const supported = config.admin?.timezones?.supportedTimezones
  const options =
    typeof supported === 'function'
      ? supported({ defaultTimezones })
      : (supported ?? defaultTimezones)
  return {
    options: options.map(({ label, value }) => ({ label, value })),
  }
}

/**
 * The zone a location keeps time in: what its events' and stays' times,
 * and its opening hours, are written in wherever they are shown. Never
 * empty, since a place with no zone has no time: a new location
 * starts in the site's default zone, as Payload's sanitized config has it,
 * and a save that would leave it without one is refused. A row stored
 * without one reads as that default, which its next save keeps. Not
 * `required`, so a create may leave it to that default. Once saved, only
 * whoever holds `location.updateTimeZones` corrects it, since every session at the
 * place moves with it.
 */
export const timeZoneField = (config: Config): Field => {
  const { options } = configTimeZones(config)
  return {
    name: 'timeZone',
    type: 'select',
    access: { update: canFieldLevel('updateTimeZones') },
    defaultValue: ({ req }) =>
      req.payload.config.admin.timezones?.defaultTimezone,
    hooks: {
      afterRead: [
        ({ req, value }) =>
          value || req.payload.config.admin.timezones?.defaultTimezone || value,
      ],
    },
    // Payload's own check that the zone is one offered, once one is given.
    validate: ((value, args) =>
      typeof value === 'string' && value !== ''
        ? select(value, args)
        : args.req.t(
            'location:timeZoneRequired' as never,
          )) satisfies SelectFieldSingleValidation,
    options,
    admin: {
      description: tr('location:timeZoneDescription'),
      position: 'sidebar',
    },
  }
}
