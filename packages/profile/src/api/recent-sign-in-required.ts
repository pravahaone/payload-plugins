import { FormRefusal, getRefusal, type Outcome } from '@pravahaone/shared'

/**
 * The error a request that changes how the account is reached throws where
 * the server asks for a recent sign-in. One dialog answers it for every form
 * (`useSignInAgain`), so it carries no sentence for a form to show.
 */
export class RecentSignInRequired extends FormRefusal {
  override name = 'RecentSignInRequired'

  constructor() {
    super('')
  }
}

/**
 * Returns a request's outcome, and throws `RecentSignInRequired` where the
 * server asks for a recent sign-in.
 */
export const requireRecentSignIn = async <T>(
  request: Promise<Outcome<T>>,
): Promise<Outcome<T>> => {
  const outcome = await request
  if (
    !outcome.ok &&
    getRefusal(outcome.refused)?.key === 'profile.refusals.signInAgain'
  ) {
    throw new RecentSignInRequired()
  }
  return outcome
}
