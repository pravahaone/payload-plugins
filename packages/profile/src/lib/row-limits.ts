/**
 * The most postal addresses and phone numbers an account may hold: the
 * `maxRows` of the users collection's arrays, safe to import in a client
 * component, so a page can disable its form at the limit before a request
 * is made. Payload's own refusal ("This field requires no more than 3 Rows")
 * is not written for a member to read.
 */
export const MAX_ADDRESSES = 3
export const MAX_PHONE_NUMBERS = 3

/** Invitations a member may have waiting at once, and send in a day. */
export const MAX_PENDING_INVITATIONS = 10
export const INVITATIONS_PER_DAY = 10
