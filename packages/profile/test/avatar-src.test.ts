import { describe, expect, it } from 'vitest'

import {
  getAvatarImageSrc,
  isUploadedAvatar,
  type AvatarSources,
} from '../src/lib/avatar-src'
import { buildGravatarUrl } from '../src/lib/gravatar'

const OFF: AvatarSources = { gravatar: false, social: false, upload: false }
const UPLOADED = 'data:image/webp;base64,UklGRg=='
const FROM_GOOGLE = 'https://lh3.googleusercontent.com/a/photo=s96-c'
const email = 'pat@example.com'

describe('the picture an avatar shows', () => {
  it('is none by default, whatever the account holds', () => {
    expect(getAvatarImageSrc({ email }, OFF)).toBeUndefined()
    expect(getAvatarImageSrc({ email, image: UPLOADED }, OFF)).toBeUndefined()
    expect(
      getAvatarImageSrc({ email, image: FROM_GOOGLE }, OFF),
    ).toBeUndefined()
  })

  it('is the uploaded picture only where upload is on', () => {
    const sources = { ...OFF, upload: true }
    expect(getAvatarImageSrc({ email, image: UPLOADED }, sources)).toBe(
      UPLOADED,
    )
    expect(
      getAvatarImageSrc({ email, image: FROM_GOOGLE }, sources),
    ).toBeUndefined()
  })

  it("is the social sign-in's picture only where that is on", () => {
    const sources = { ...OFF, social: true }
    expect(getAvatarImageSrc({ email, image: FROM_GOOGLE }, sources)).toBe(
      FROM_GOOGLE,
    )
    expect(
      getAvatarImageSrc({ email, image: UPLOADED }, sources),
    ).toBeUndefined()
  })

  it('is the Gravatar where that is on and no other picture is shown', () => {
    const sources = { ...OFF, gravatar: true }
    const gravatar = buildGravatarUrl(email)
    expect(getAvatarImageSrc({ email }, sources)).toBe(gravatar)
    // A stored picture whose source is off does not hide the Gravatar.
    expect(getAvatarImageSrc({ email, image: FROM_GOOGLE }, sources)).toBe(
      gravatar,
    )
    expect(getAvatarImageSrc({ email, image: UPLOADED }, sources)).toBe(
      gravatar,
    )
    expect(getAvatarImageSrc({}, sources)).toBeUndefined()
  })

  it('puts an uploaded or a social picture before the Gravatar', () => {
    const sources = { gravatar: true, social: true, upload: true }
    expect(getAvatarImageSrc({ email, image: UPLOADED }, sources)).toBe(
      UPLOADED,
    )
    expect(getAvatarImageSrc({ email, image: FROM_GOOGLE }, sources)).toBe(
      FROM_GOOGLE,
    )
  })
})

describe('an uploaded picture', () => {
  it('is an image carried in the value, not an address', () => {
    expect(isUploadedAvatar(UPLOADED)).toBe(true)
    expect(isUploadedAvatar('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
    expect(isUploadedAvatar(FROM_GOOGLE)).toBe(false)
    expect(isUploadedAvatar('data:text/html;base64,PGI+')).toBe(false)
  })
})
