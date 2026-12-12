import type {
  CollectionConfig,
  CollectionSlug,
  Config,
  Field,
  SelectFieldManyValidation,
  SelectFieldSingleValidation,
  TextFieldSingleValidation,
} from 'payload'

import { DAYS, isClockTime } from '@pravahaone/payload-fields/hours'

import { anyone, can } from '../access'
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

/** A season is both of its months or neither. */
const bothMonths: SelectFieldSingleValidation = (
  value,
  { req, siblingData },
) => {
  const { from, until } = siblingData as { from?: unknown; until?: unknown }
  return Boolean(from) === Boolean(until) || !value
    ? true
    : req.t('location:activitySeasonBoth' as never)
}

/** Who leads an activity, where the site keeps the biographies. */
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
 * What recurs at a location with no end: a class every weekday morning,
 * an evening session at a time that moves with the season, a Sunday
 * market, a second-Saturday program. A dated occurrence is an
 * event, and a closure a notice; neither edits an activity. It repeats on
 * days of the week or on one weekday of the month, at times kept as the
 * place's clock reads them, each row of times holding in the months it
 * names, so a listing lays its occurrences out in the location's zone.
 * Public, as a location is; whoever keeps the activities writes. Who leads
 * it is a biography where the site has the editorial records.
 */
export const activities = (
  { slugs }: ResolvedLocationOptions,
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
              validate: bothMonths,
            },
            {
              name: 'until',
              type: 'select',
              admin: { width: '25%' },
              label: tr('location:seasonUntil'),
              options: MONTHS,
              validate: bothMonths,
            },
          ],
        },
      ],
    },
  ],
  timestamps: true,
  versions: false,
})
