import { SHORTEST_ENCRYPTION_KEY } from '@pravahaone/payload-fields/encrypted'

import type { ResolvedProfileOptions } from './options'

/**
 * Returns the warnings logged at start-up about the options the app passed,
 * as Payload warns of a missing email adapter: each a problem a member would
 * otherwise meet first.
 */
export const getBootWarnings = (options: ResolvedProfileOptions): string[] => [
  ...(options.auth.baseUrl
    ? []
    : [
        'profile: auth.baseUrl is not set, so verification and magic-link emails carry relative links, which cannot be clicked.',
      ]),
  ...(options.memberPolicy.collectBirthdate &&
  options.crypto.encryptionKeys.length === 0
    ? [
        'profile: memberPolicy.collectBirthdate is on with no crypto.encryptionKeys, so saving a birthdate throws rather than store plaintext.',
      ]
    : []),
  ...(options.social.apple && !options.social.apple.relayRegistered
    ? [
        "profile: Apple may create accounts here. A member who keeps their address private gets our mail through Apple's relay, which refuses a sending domain that is not registered with Apple. Register the domain, then set social.apple.relayRegistered.",
      ]
    : []),
  ...(options.crypto.encryptionKeys.some(
    (key) => key.length < SHORTEST_ENCRYPTION_KEY,
  )
    ? [
        `profile: a key in crypto.encryptionKeys is shorter than ${SHORTEST_ENCRYPTION_KEY} characters; generate one with: openssl rand -base64 32`,
      ]
    : []),
]
