import type { Wallet } from '../../lib/routes'
import { WALLET_BADGES } from './badges.generated'

/** A wallet's own badge: its SVG, and its size in CSS pixels. */
export type WalletBadge = { height: number; svg: string; width: number }

/**
 * Returns a wallet's own "Add to" badge in a language, as its maker draws it
 * (the only art either wallet allows for the link), else in English. The plugin
 * ships each of its languages that the maker's pack has
 * (`scripts/wallet-badges.mjs`).
 */
export const getWalletBadge = (wallet: Wallet, locale: string): WalletBadge =>
  WALLET_BADGES[wallet][locale] ?? WALLET_BADGES[wallet].en!
