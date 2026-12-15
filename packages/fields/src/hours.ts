import type { ArrayField, TextFieldSingleValidation } from 'payload'

import { translateLabel } from './translations/labels'

/** The days a row of hours may cover, as stored; schema.org's names. */
export const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Returns whether a value is a time of day as HH:MM on a 24-hour clock, as the
 * hours field stores it: a clock's reading with no date, so it never moves
 * with daylight saving.
 * @example
 * isClockTime('09:30') // true
 */
export const isClockTime = (value: unknown): value is string =>
  typeof value === 'string' && TIME.test(value)

/**
 * Requires a time as HH:MM on a 24-hour clock, or nothing, and a row with
 * both its times or neither, so that a row with only a note is kept.
 */
const validateHoursRow: TextFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  if (value && !isClockTime(value)) {
    return req.t('payload-fields:hoursTime' as never)
  }
  const { closes, opens } = (siblingData ?? {}) as HoursRow
  return Boolean(opens) === Boolean(closes)
    ? true
    : req.t('payload-fields:hoursBothTimes' as never)
}

/** A row of the hours field, as a document carries it. */
export type HoursRow = {
  closes?: null | string
  days: string[]
  id?: null | string
  note?: null | string
  opens?: null | string
}

/**
 * Returns the `hours` field: when somewhere is open, as rows of days with the
 * hours they keep and a localized note saying what the row is for. One shape
 * wherever hours are kept, so that a reader of the rows reads them all.
 */
export const hoursField = ({
  description,
}: {
  /**
   * What the admin panel says the rows are for, where the collection's own
   * wording differs.
   */
  description?: NonNullable<ArrayField['admin']>['description']
} = {}): ArrayField => ({
  name: 'hours',
  type: 'array',
  label: translateLabel('payload-fields:hours'),
  admin: {
    description:
      description ?? translateLabel('payload-fields:hoursRowDescription'),
  },
  fields: [
    {
      name: 'days',
      type: 'select',
      label: translateLabel('payload-fields:hoursDays'),
      hasMany: true,
      options: DAYS.map((day) => ({
        label: translateLabel(`payload-fields:day${day}`),
        value: day,
      })),
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'opens',
          type: 'text',
          label: translateLabel('payload-fields:hoursOpens'),
          admin: { placeholder: '09:00', width: '50%' },
          validate: validateHoursRow,
        },
        {
          name: 'closes',
          type: 'text',
          label: translateLabel('payload-fields:hoursCloses'),
          admin: { placeholder: '17:00', width: '50%' },
          validate: validateHoursRow,
        },
      ],
    },
    {
      name: 'note',
      type: 'text',
      label: translateLabel('payload-fields:hoursNote'),
      localized: true,
    },
  ],
})
