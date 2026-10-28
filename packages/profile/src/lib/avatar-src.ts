import { gravatarUrl } from './gravatar'

/** The fields an avatar lookup needs; structural so any user shape fits. */
type AvatarSubject = {
  email?: string | null
  image?: string | null
}

/**
 * The one place the "which avatar source wins" priority is decided, used
 * everywhere an avatar renders so the call sites cannot drift apart.
 *
 * Two automatic tiers, neither a member action:
 *
 *   1. `image`, a linked photo. Google supplies one automatically on social
 *      sign-in, even when the person never set a profile picture there, so
 *      it is not always a genuine choice, but it is the only per-account
 *      source.
 *   2. Gravatar, by email, for accounts with no linked photo. Only a guess:
 *      most emails have no Gravatar, which is what `d=404` in `gravatar.ts`
 *      is for. `AvatarImage`'s load-error handling falls through to
 *      `AvatarFallback` when it 404s, so no existence check is needed here.
 *
 * Callers render `IdenticonAvatarFallback` for the remaining case, no
 * `image` and no Gravatar hit: a generated colored-initials avatar.
 */
export const avatarImageSrc = (subject: AvatarSubject): string | undefined =>
  subject.image ?? gravatarUrl(subject.email)
