import { FormRefusal, refusalOf, type Outcome } from '@pravahaone/shared'

/**
 * The error a request that changes how the account is reached throws where
 * the server asks for a recent sign-in. One dialog answers it for every form
 * (`useSignInAgain`), so it carries no sentence for a form to show.
 */
export class SignInAgain extends FormRefusal {
  override name = 'SignInAgain'

  constructor() {
    super('')
  }
}

/** A request the server holds to a recent sign-in: its outcome, or `SignInAgain` thrown. */
export const recentlySignedIn = async <T>(
  request: Promise<Outcome<T>>,
): Promise<Outcome<T>> => {
  const outcome = await request
  if (
    !outcome.ok &&
    refusalOf(outcome.refused)?.key === 'profile.refusals.signInAgain'
  ) {
    throw new SignInAgain()
  }
  return outcome
}
