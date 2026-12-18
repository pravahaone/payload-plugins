/** What decides how an account may sign in: what it has, and one option. */
export type SignInFacts = {
  /** A confirmed authenticator app. */
  app: boolean
  /** The app's `twoFactor.emailAndTextFallback` option. */
  fallback: boolean
  passkey: boolean
  password: boolean
  /** A linked Apple or Google sign-in. */
  provider: boolean
}

/** A complete way into an account; `link` is the emailed link or code. */
export type WayIn =
  | 'link'
  | 'passkey'
  | 'password'
  | 'password+app'
  | 'password+passkey'
  | 'provider'

/**
 * Returns whether the mailbox alone is refused to an account: it has a passkey
 * or an app, no fallback, and another complete way in. An app is only a
 * second step, so an account whose one first step is its mailbox keeps it.
 */
export const isMailboxRefusedTo = ({
  app,
  fallback,
  passkey,
  password,
  provider,
}: SignInFacts): boolean =>
  !fallback && (app || passkey) && (passkey || password || provider)

/**
 * Returns every complete way into an account, never none: no change to what
 * an account has may leave it with no way in.
 */
export const getWaysIn = (facts: SignInFacts): WayIn[] => {
  const { app, passkey, password, provider } = facts
  return [
    ...(passkey ? (['passkey'] as const) : []),
    ...(provider ? (['provider'] as const) : []),
    ...(password
      ? ([
          passkey ? 'password+passkey' : app ? 'password+app' : 'password',
        ] as const)
      : []),
    ...(password && passkey && app ? (['password+app'] as const) : []),
    ...(isMailboxRefusedTo(facts) ? [] : (['link'] as const)),
  ]
}
