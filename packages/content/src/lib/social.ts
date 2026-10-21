/** The networks a social link may point at. */
export type SocialTypes =
  | 'bluesky'
  | 'facebook'
  | 'github'
  | 'instagram'
  | 'linkedin'
  | 'pinterest'
  | 'twitch'
  | 'twitter'
  | 'vimeo'
  | 'youtube'

export const socialTypeLabels: Record<SocialTypes, string> = {
  bluesky: 'Bluesky',
  facebook: 'Facebook',
  github: 'GitHub',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  pinterest: 'Pinterest',
  twitch: 'Twitch',
  twitter: 'X (Twitter)',
  vimeo: 'Vimeo',
  youtube: 'YouTube',
}
