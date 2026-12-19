/**
 * Returns the page in `locale` where an account a provider made accepts the
 * terms, going on to `redirectTo`, a path in the app, once it has.
 */
export const buildFinishJoiningPath = (
  locale: string,
  redirectTo?: string,
): string =>
  `/${locale}/auth/finish-joining${redirectTo ? `?${new URLSearchParams({ redirectTo })}` : ''}`
