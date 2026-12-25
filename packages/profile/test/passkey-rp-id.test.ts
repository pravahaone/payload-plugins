import { describe, expect, it } from 'vitest'

import { buildBetterAuthLiveOptions } from '../src/auth/better-auth.config'
import { resolveProfileOptions } from '../src/options'

type PasskeyPlugin =
  | {
      options?: {
        authenticatorSelection?: { userVerification?: string }
        rpID?: string
      }
    }
  | undefined

const SITE = 'https://www.example.org'

/** The passkey plugin's options for a site at `SITE` with `passkey`. */
const getPasskey = (passkey: unknown) =>
  (
    (
      buildBetterAuthLiveOptions(
        resolveProfileOptions({
          auth: { baseUrl: SITE },
          signIn: { passkey },
        } as never),
      ).plugins ?? []
    ).find((each) => each.id === 'passkey') as PasskeyPlugin
  )?.options

describe("the domain a site's passkeys are bound to", () => {
  it("is left to Better Auth, which takes the site's host, where none is given", () => {
    expect(getPasskey(true)?.rpID).toBeUndefined()
    expect(getPasskey({})?.rpID).toBeUndefined()
  }, 60_000)

  it('is `signIn.passkey.rpID`, with user verification still required', () => {
    const options = getPasskey({ rpID: 'example.org' })
    expect(options?.rpID).toBe('example.org')
    expect(options?.authenticatorSelection?.userVerification).toBe('required')
  }, 60_000)

  it("takes the site's own host", () => {
    expect(getPasskey({ rpID: 'www.example.org' })?.rpID).toBe(
      'www.example.org',
    )
  }, 60_000)

  it('is read in small letters, as a host is', () => {
    expect(getPasskey({ rpID: 'Example.ORG' })?.rpID).toBe('example.org')
  }, 60_000)

  it('needs `auth.baseUrl`, the address it is checked against', () => {
    expect(() =>
      resolveProfileOptions({
        signIn: { passkey: { rpID: 'example.org' } },
      } as never),
    ).toThrow('signIn.passkey.rpID: set `auth.baseUrl` too')
  })

  it("refuses one that is neither the site's host nor a parent of it", () => {
    for (const rpID of [
      'other.org',
      'org',
      'evil-example.org',
      'members.example.org',
      'https://example.org',
      'example.org/',
    ]) {
      expect(
        () =>
          resolveProfileOptions({
            auth: { baseUrl: SITE },
            signIn: { passkey: { rpID } },
          } as never),
        rpID,
      ).toThrow('signIn.passkey.rpID')
    }
  })
})
