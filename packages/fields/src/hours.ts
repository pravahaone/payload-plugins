import type { ArrayField, TextFieldSingleValidation } from 'payload'

import { tr } from './translations/labels'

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
 * A time as HH:MM on a 24-hour clock, or nothing; and a row has both its
 * times or neither, so a row with only a note stays.
 */
const aTime: TextFieldSingleValidation = (value, { req, siblingData }) => {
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
 * When somewhere is open: rows of days with the hours they keep and a
 * localized note saying what the row is for. One shape for a location and
 * for a facility that keeps its own hours, so a
 * reader of the rows reads both, and the column names never differ.
 */
export const hoursField = ({
  description,
}: {
  /** What the panel says the rows are for, where the collection's own wording differs. */
  description?: NonNullable<ArrayField['admin']>['description']
} = {}): ArrayField => ({
  name: 'hours',
  type: 'array',
  label: tr('payload-fields:hours'),
  admin: {
    description: description ?? tr('payload-fields:hoursRowDescription'),
  },
  fields: [
    {
      name: 'days',
      type: 'select',
      label: tr('payload-fields:hoursDays'),
      hasMany: true,
      options: DAYS.map((day) => ({
        label: tr(`payload-fields:day${day}`),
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
          label: tr('payload-fields:hoursOpens'),
          admin: { placeholder: '09:00', width: '50%' },
          validate: aTime,
        },
        {
          name: 'closes',
          type: 'text',
          label: tr('payload-fields:hoursCloses'),
          admin: { placeholder: '17:00', width: '50%' },
          validate: aTime,
        },
      ],
    },
    {
      name: 'note',
      type: 'text',
      label: tr('payload-fields:hoursNote'),
      localized: true,
    },
  ],
})
