/** The fields an avatar lookup needs; structural so any user shape fits. */
type AvatarSubject = {
  /** The Gravatar URL `/users/me` adds where `avatars.gravatar` is on. */
  gravatar?: string | null
  image?: string | null
}

/**
 * Returns the image an avatar shows: the linked photo (`image`, which Google
 * sets on a social sign-in), else the Gravatar where `avatars.gravatar` is
 * on, else nothing, for the caller to draw a fallback. Most addresses have
 * no Gravatar, so its URL asks for a 404 (`d=404`), which the image's own
 * load-error handling falls through.
 */
export const getAvatarImageSrc = (subject: AvatarSubject): string | undefined =>
  subject.image ?? subject.gravatar ?? undefined
