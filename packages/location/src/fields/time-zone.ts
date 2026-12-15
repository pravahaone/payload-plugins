import type { Config, Field, SelectFieldSingleValidation } from 'payload'
import { defaultTimezones, select } from 'payload/shared'

import { canFieldLevel } from '../access'
import { tr } from '../translations/labels'

/**
 * Returns the time zones the app offers, as Payload's own date fields read
 * them: `admin.timezones.supportedTimezones`, else Payload's default list.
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
 * Returns the `timezone` field: the time zone a location's times are written
 * in. A new location starts in the app's default zone
 * (`admin.timezones.defaultTimezone`), a stored row without one reads as that
 * default, and a save that would leave it empty is refused. It is not
 * `required`, so a create may leave it to the default. Once saved, only a
 * holder of `updateTimezones` changes it, since every time at the location
 * moves with it.
 */
export const timezoneField = (config: Config): Field => {
  const { options } = configTimeZones(config)
  return {
    name: 'timezone',
    type: 'select',
    access: { update: canFieldLevel('updateTimezones') },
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
            'location:timezoneRequired' as never,
          )) satisfies SelectFieldSingleValidation,
    options,
    admin: {
      description: tr('location:timezoneDescription'),
      position: 'sidebar',
    },
  }
}
