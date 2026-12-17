import { describe, expect, it } from 'vitest'

import { buildGravatarUrl } from '../src/lib/gravatar'
import { addAvatar } from '../src/users/hooks/add-avatar'
import { payloadWith } from './options'

type Options = NonNullable<Parameters<typeof payloadWith>[0]>

const FROM_GOOGLE = 'https://lh3.googleusercontent.com/a/photo=s96-c'
const UPLOADED = 'data:image/webp;base64,UklGRg=='
const email = 'pat@example.com'

/** The `avatar` of the `/users/me` answer for an account with `image`. */
const getAnswer = async (
  image: null | string,
  avatars?: Options['avatars'],
): Promise<unknown> => {
  const response = await addAvatar({
    req: { payload: payloadWith({ avatars }) },
    response: { user: { email, id: 1, image } },
  } as never)
  return (response as { user: { avatar: unknown } }).user.avatar
}

describe("the picture `/users/me` answers for the member's avatar", () => {
  it('is null by default, for the generated avatar', async () => {
    expect(await getAnswer(null)).toBeNull()
    expect(await getAnswer(FROM_GOOGLE)).toBeNull()
    expect(await getAnswer(UPLOADED)).toBeNull()
  })

  it('is the picture of each source the site turned on', async () => {
    expect(await getAnswer(FROM_GOOGLE, { social: true })).toBe(FROM_GOOGLE)
    expect(await getAnswer(UPLOADED, { upload: true })).toBe(UPLOADED)
    expect(await getAnswer(null, { gravatar: true })).toBe(
      buildGravatarUrl(email),
    )
  })

  it('is the Gravatar when the stored picture is from a source that is off', async () => {
    expect(await getAnswer(FROM_GOOGLE, { gravatar: true })).toBe(
      buildGravatarUrl(email),
    )
  })

  it('leaves a signed-out answer as it is', async () => {
    const response = { user: null }
    expect(
      await addAvatar({
        req: { payload: payloadWith() },
        response,
      } as never),
    ).toBe(response)
  })
})
