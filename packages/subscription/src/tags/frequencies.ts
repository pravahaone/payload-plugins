import { tr } from '../translations/labels'

/** How often a tag mails its subscribers. */
export const TAG_FREQUENCIES = [
  { label: tr('subscription:tags.frequencyImmediate'), value: 'immediate' },
  { label: tr('subscription:tags.frequencyDaily'), value: 'daily' },
  { label: tr('subscription:tags.frequencyWeekly'), value: 'weekly' },
] as const

/** One of the frequencies' values. */
export type TagFrequency = (typeof TAG_FREQUENCIES)[number]['value']
