import { buildGravatarUrl } from './gravatar'

/** Where a member's picture may come from: the resolved `avatars` option. */
export type AvatarSources = {
  /** Whether a member shows their Gravatar. */
  gravatar: boolean
  /** Whether a member shows the picture a social sign-in gave. */
  social: boolean
  /** Whether a member shows a picture they uploaded. */
  upload: boolean
}

/** The fields an avatar lookup needs; structural so any user shape fits. */
type AvatarSubject = {
  email?: string | null
  image?: string | null
}

const UPLOADED_IMAGE = /^data:image\/(?:jpeg|png|webp);base64,/

/**
 * Returns whether a stored `image` is a picture the member uploaded: an
 * image carried in the value itself, where a social sign-in stores an
 * address.
 */
export const isUploadedAvatar = (image: string): boolean =>
  UPLOADED_IMAGE.test(image)

/**
 * Returns the picture an avatar shows, or undefined when the caller draws
 * the generated one (`getAvatarFallback`). In order: the uploaded
 * picture, when `avatars.upload` is on; a social sign-in's picture, when
 * `avatars.social` is on; the Gravatar, when `avatars.gravatar` is on. It
 * reads only the account and the options, so the server and every client
 * pick the same picture.
 *
 * Most addresses have no Gravatar, so its URL asks for a 404 (`d=404`),
 * which the image's own load-error handling falls through.
 */
export const getAvatarImageSrc = (
  subject: AvatarSubject,
  sources: AvatarSources,
): string | undefined => {
  const { email, image } = subject
  if (image && (isUploadedAvatar(image) ? sources.upload : sources.social)) {
    return image
  }
  return sources.gravatar ? buildGravatarUrl(email) : undefined
}
