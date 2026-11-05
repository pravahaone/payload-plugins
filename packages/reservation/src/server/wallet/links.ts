import type { Payload } from 'payload'

import { walletPath, type Wallet } from '../../lib/routes'
import { reservationOptions } from '../../options'
import { ticketLinkKey } from '../ticket-code'

/**
 * Returns the paths that add a ticket to each wallet the app offers, with the
 * ticket link's key: the ticket's page and its emails link them. A wallet
 * without its settings is left out.
 */
export const walletLinks = (
  payload: Payload,
  code: string,
): Partial<Record<Wallet, string>> => {
  const { wallet } = reservationOptions(payload)
  const key = ticketLinkKey(payload.secret, code)
  return {
    ...(wallet.apple ? { apple: walletPath(code, 'apple', key) } : {}),
    ...(wallet.google ? { google: walletPath(code, 'google', key) } : {}),
  }
}
