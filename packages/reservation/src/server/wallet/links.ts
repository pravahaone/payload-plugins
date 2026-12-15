import type { Payload } from 'payload'

import { buildWalletPath, type Wallet } from '../../lib/routes'
import { getReservationOptions } from '../../options'
import { computeTicketLinkKey } from '../ticket-code'

/**
 * Returns the paths that add a ticket to each wallet the app offers, with the
 * ticket link's key: the ticket's page and its emails link them. A wallet
 * without its settings is left out.
 */
export const buildWalletLinks = (
  payload: Payload,
  code: string,
): Partial<Record<Wallet, string>> => {
  const { wallet } = getReservationOptions(payload)
  const key = computeTicketLinkKey(payload.secret, code)
  return {
    ...(wallet.apple ? { apple: buildWalletPath(code, 'apple', key) } : {}),
    ...(wallet.google ? { google: buildWalletPath(code, 'google', key) } : {}),
  }
}
