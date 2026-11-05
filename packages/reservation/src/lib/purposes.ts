/** Why a guest is staying; `other` opens a free-text field. */
export const STAY_PURPOSES = [
  { label: 'Personal retreat', value: 'personal-retreat' },
  { label: 'Family visit', value: 'family-visit' },
  { label: 'Volunteering / work visit', value: 'volunteer-work' },
  { label: 'Event attendance', value: 'event-attendance' },
  { label: 'Other', value: 'other' },
] as const

export type StayPurpose = (typeof STAY_PURPOSES)[number]['value']

export const isStayPurpose = (value: unknown): value is StayPurpose =>
  typeof value === 'string' &&
  STAY_PURPOSES.some((purpose) => purpose.value === value)
