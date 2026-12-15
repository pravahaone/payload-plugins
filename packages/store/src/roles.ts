import type { StoreAccess } from './options'

/**
 * The capability name for each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const STORE_PERMISSIONS = {
  manageProducts: 'store.manageProducts',
  manageInventory: 'store.manageInventory',
  manageStoreSettings: 'store.manageStoreSettings',
  manageOrders: 'store.manageOrders',
} as const satisfies Record<keyof StoreAccess, string>
