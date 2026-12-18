import type { Field, FieldHook, GroupField } from 'payload'

import { tr } from '../translations/labels'

/**
 * How much of a date is known: the day, the month, or the year. A date
 * known not at all is left empty.
 */
const DATE_PRECISIONS = ['day', 'month', 'year'] as const
export type DatePrecision = (typeof DATE_PRECISIONS)[number]

const isPrecision = (value: unknown): value is DatePrecision =>
  DATE_PRECISIONS.some((precision) => precision === value)

/**
 * Returns the first day of the period a date names, at noon UTC as
 * Payload's picker keeps a day: "March 1921" is 1921-03-01, "1857" is
 * 1857-01-01. A date sorts and filters as the start of what is known of
 * it, and the precision says how much of it to print.
 */
export const getStartOfPeriod = (
  value: unknown,
  precision: DatePrecision,
): string | undefined => {
  if (value === null || value === undefined || value === '') return undefined
  const date = new Date(value as Date | string)
  if (Number.isNaN(date.getTime())) return undefined
  const start = new Date(0)
  // `setUTCFullYear`, as `Date.UTC` reads a year from 0 to 99 as 1900 on.
  start.setUTCFullYear(
    date.getUTCFullYear(),
    precision === 'year' ? 0 : date.getUTCMonth(),
    precision === 'day' ? date.getUTCDate() : 1,
  )
  start.setUTCHours(12, 0, 0, 0)
  return start.toISOString()
}

/**
 * Returns the month (1–12) of a date known to the month, for "this month
 * in any year"; null otherwise.
 */
export const getMonth = (value: unknown, precision: unknown): null | number => {
  if (precision === 'year' || !value) return null
  const date = new Date(value as Date | string)
  return Number.isNaN(date.getTime()) ? null : date.getUTCMonth() + 1
}

const getPrecision = (siblingData: unknown): DatePrecision => {
  const precision = (siblingData as { precision?: unknown } | undefined)
    ?.precision
  return isPrecision(precision) ? precision : 'day'
}

/** Stores the date as the start of the period its precision names. */
const normalizeToPeriodStart: FieldHook = ({ siblingData, value }) =>
  getStartOfPeriod(value, getPrecision(siblingData)) ?? value

/** Sets the month beside the date, so a listing can ask for it in any year. */
const setMonth: FieldHook = ({ siblingData }) => {
  const { date, precision } = (siblingData ?? {}) as {
    date?: unknown
    precision?: unknown
  }
  return getMonth(date, precision)
}

/**
 * Builds a date field as far as the date is known: the date, how much of
 * it is known, and whether it is approximate, so "1921", "March 1921" and
 * "c. 1857" are each stored as what they are. The date is kept as the
 * period's first day, so it sorts and filters as a date; `month` is kept
 * beside it for "this month in any year", empty where only the year is
 * known. `end` makes it a span, the end at the same precision.
 */
export const dateWithPrecisionField = (
  name: string,
  {
    description,
    end = false,
    label,
    required = false,
  }: {
    description?: ReturnType<typeof tr>
    end?: boolean
    label: ReturnType<typeof tr>
    required?: boolean
  },
): GroupField => {
  const endField: Field[] = end
    ? [
        {
          name: 'end',
          type: 'date',
          admin: {
            description: tr('content:dates.endDescription'),
            width: '25%',
          },
          hooks: { beforeChange: [normalizeToPeriodStart] },
          label: tr('content:dates.end'),
          validate: (value, { siblingData, req }) => {
            const start = (siblingData as { date?: unknown }).date
            if (!value || !start) return true
            return (
              new Date(value).getTime() >=
                new Date(start as Date | string).getTime() ||
              req.t('content:dates.endBeforeStart' as never)
            )
          },
        },
      ]
    : []
  return {
    name,
    type: 'group',
    admin: { ...(description ? { description } : {}) },
    label,
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'date',
            type: 'date',
            admin: { width: end ? '25%' : '40%' },
            hooks: { beforeChange: [normalizeToPeriodStart] },
            index: true,
            label: tr('content:dates.date'),
            required,
          },
          {
            name: 'precision',
            type: 'select',
            admin: {
              description: tr('content:dates.precisionDescription'),
              width: end ? '25%' : '40%',
            },
            defaultValue: 'day',
            label: tr('content:dates.precision'),
            options: DATE_PRECISIONS.map((value) => ({
              label: tr(`content:dates.precisions.${value}`),
              value,
            })),
          },
          {
            name: 'circa',
            type: 'checkbox',
            admin: { style: { alignSelf: 'center' }, width: '20%' },
            label: tr('content:dates.circa'),
          },
          ...endField,
        ],
      },
      {
        name: 'month',
        type: 'number',
        admin: { hidden: true },
        hooks: { beforeChange: [setMonth] },
        index: true,
        max: 12,
        min: 1,
      },
    ],
  }
}
