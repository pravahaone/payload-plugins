import type {
  CollectionConfig,
  CollectionSlug,
  Config,
  DateFieldValidation,
  Field,
  SelectFieldManyValidation,
  SelectFieldSingleValidation,
  TextFieldSingleValidation,
} from 'payload'
import { date } from 'payload/shared'

import { DAY } from '@pravahaone/payload-fields/day'
import { DAYS, isClockTime } from '@pravahaone/payload-fields/hours'

import { anyone, can, canFieldLevel } from '../access'
import { WEEKS_OF_MONTH } from '../lib/occurrences'
import type { ResolvedLocationOptions } from '../options'
import { ACTIVITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Returns a validator for a time as HH:MM on a 24-hour clock, required or
 * not. A badly written time gets the hours field's message, so the rule is
 * worded once.
 */
const aTime =
  (required: boolean): TextFieldSingleValidation =>
  (value, { req }) =>
    !value
      ? !required || req.t('location:activityTimeRequired' as never)
      : isClockTime(value) || req.t('payload-fields:hoursTime' as never)

/**
 * The months a row of times may name for the span it applies in, labeled in
 * the admin panel's language.
 */
const MONTHS = Array.from({ length: 12 }, (_, index) => ({
  label: ({ i18n }: { i18n: { language: string } }) =>
    new Intl.DateTimeFormat(i18n.language, {
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2026, index, 1))),
  value: String(index + 1),
}))

/** Requires a row of times to name both months of its span, or neither. */
const validateSeasonMonths: SelectFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { from, until } = siblingData as { from?: unknown; until?: unknown }
  return Boolean(from) === Boolean(until) || !value
    ? true
    : req.t('location:activitySeasonBoth' as never)
}

/** Refuses a row's last day that is before its first, as a visitor reads them. */
const validateLastDay: DateFieldValidation = (value, args) => {
  const valid = date(value, args)
  if (valid !== true || !value) return valid
  const { firstDay } = args.siblingData as { firstDay?: null | string }
  const day = (at: Date | string) => new Date(at).toISOString().slice(0, 10)
  return !firstDay || day(value) >= day(firstDay)
    ? true
    : args.req.t('location:activityLastDayTooEarly' as never)
}

/**
 * Returns the `leaders` field, a relationship to the biographies, where the
 * app has that collection; else no field.
 */
const leadersField = (biographies: string, config: Config): Field[] =>
  config.collections?.some(({ slug }) => slug === biographies)
    ? [
        {
          name: 'leaders',
          type: 'relationship',
          admin: { width: '50%' },
          hasMany: true,
          label: tr('location:activityLeaders'),
          relationTo: biographies as CollectionSlug,
        },
      ]
    : []

/**
 * Returns the `activities` collection: what recurs at a location with no
 * end, such as a class every weekday morning, a Sunday market or a
 * second-Saturday program. An activity repeats on days of the week or on one
 * weekday of the month, at times on the location's clock, each row of times
 * applying in the months it names, so a listing places its occurrences in the
 * location's time zone. Anyone reads it; a holder of `manageActivities`
 * writes.
 */
export const createActivitiesCollection = (
  { slugMap: slugs }: ResolvedLocationOptions,
  config: Config,
): CollectionConfig => ({
  slug: ACTIVITIES_SLUG,
  access: {
    create: can('manageActivities'),
    delete: can('manageActivities'),
    read: anyone,
    update: can('manageActivities'),
  },
  admin: {
    defaultColumns: ['name', 'location', 'updatedAt'],
    description: tr('location:activitiesDescription'),
    useAsTitle: 'name',
  },
  labels: {
    plural: tr('location:activities'),
    singular: tr('location:activity'),
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: ({ t }) => t('general:name'),
      localized: true,
      required: true,
    },
    {
      name: 'location',
      type: 'relationship',
      index: true,
      label: tr('location:activityLocation'),
      relationTo: LOCATIONS_SLUG,
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      label: tr('location:activityDescription'),
      localized: true,
    },
    {
      type: 'row',
      fields: [
        ...leadersField(slugs.biographies, config),
        {
          name: 'attendance',
          type: 'select',
          admin: { width: '50%' },
          defaultValue: 'in-person',
          label: tr('location:activityAttendance'),
          options: [
            { label: tr('location:attendanceInPerson'), value: 'in-person' },
            { label: tr('location:attendanceOnline'), value: 'online' },
            { label: tr('location:attendanceBoth'), value: 'both' },
          ],
        },
      ],
    },
    {
      name: 'howToJoin',
      type: 'textarea',
      admin: { description: tr('location:activityHowToJoinDescription') },
      label: tr('location:activityHowToJoin'),
      localized: true,
    },
    {
      name: 'link',
      type: 'text',
      admin: { description: tr('location:activityLinkDescription') },
      label: tr('location:activityLink'),
    },
    {
      name: 'repeats',
      type: 'group',
      label: tr('location:activityRepeats'),
      fields: [
        {
          name: 'every',
          type: 'radio',
          admin: { layout: 'horizontal' },
          defaultValue: 'week',
          options: [
            { label: tr('location:repeatsWeekly'), value: 'week' },
            { label: tr('location:repeatsMonthly'), value: 'month' },
          ],
        },
        {
          name: 'days',
          type: 'select',
          admin: {
            condition: (_, siblingData) => siblingData?.every !== 'month',
          },
          hasMany: true,
          label: tr('location:repeatsDays'),
          options: DAYS.map((day) => ({ label: day, value: day })),
          validate: ((value, { req, siblingData }) =>
            (siblingData as { every?: unknown }).every === 'month' ||
            (Array.isArray(value) && value.length > 0) ||
            req.t(
              'location:repeatsDaysRequired' as never,
            )) satisfies SelectFieldManyValidation,
        },
        {
          type: 'row',
          fields: [
            {
              name: 'week',
              type: 'select',
              admin: {
                condition: (_, siblingData) => siblingData?.every === 'month',
                width: '50%',
              },
              label: tr('location:repeatsWeek'),
              options: WEEKS_OF_MONTH.map((value) => ({
                label: tr(`location:weeks.${value}`),
                value,
              })),
            },
            {
              name: 'day',
              type: 'select',
              admin: {
                condition: (_, siblingData) => siblingData?.every === 'month',
                width: '50%',
              },
              label: tr('location:repeatsDay'),
              options: DAYS.map((day) => ({ label: day, value: day })),
              validate: ((value, { req, siblingData }) => {
                const { every, week } = siblingData as {
                  every?: unknown
                  week?: unknown
                }
                return every !== 'month' || (value && week)
                  ? true
                  : req.t('location:repeatsMonthlyRequired' as never)
              }) satisfies SelectFieldSingleValidation,
            },
          ],
        },
      ],
    },
    {
      name: 'times',
      type: 'array',
      admin: { description: tr('location:activityTimesDescription') },
      label: tr('location:activityTimes'),
      minRows: 1,
      required: true,
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'start',
              type: 'text',
              admin: { placeholder: '07:30', width: '25%' },
              label: tr('location:timeStart'),
              validate: aTime(true),
            },
            {
              name: 'end',
              type: 'text',
              admin: { placeholder: '08:15', width: '25%' },
              label: tr('location:timeEnd'),
              validate: aTime(false),
            },
            {
              name: 'from',
              type: 'select',
              admin: { width: '25%' },
              label: tr('location:seasonFrom'),
              options: MONTHS,
              validate: validateSeasonMonths,
            },
            {
              name: 'until',
              type: 'select',
              admin: { width: '25%' },
              label: tr('location:seasonUntil'),
              options: MONTHS,
              validate: validateSeasonMonths,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'firstDay',
              type: 'date',
              admin: {
                ...DAY,
                description: tr('location:seasonDayDescription'),
                width: '50%',
              },
              label: tr('location:seasonFirstDay'),
            },
            {
              name: 'lastDay',
              type: 'date',
              admin: {
                ...DAY,
                width: '50%',
              },
              label: tr('location:seasonLastDay'),
              validate: validateLastDay,
            },
          ],
        },
      ],
    },
    {
      name: 'daysOff',
      type: 'array',
      admin: { description: tr('location:activityDaysOffDescription') },
      label: tr('location:activityDaysOff'),
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'day',
              type: 'date',
              required: true,
              admin: { ...DAY, width: '50%' },
              label: tr('location:activityDayOff'),
            },
            {
              name: 'note',
              type: 'text',
              access: { read: canFieldLevel('manageActivities') },
              admin: { width: '50%' },
              label: tr('location:activityDayOffNote'),
              localized: true,
            },
          ],
        },
      ],
    },
  ],
  timestamps: true,
  versions: false,
})
