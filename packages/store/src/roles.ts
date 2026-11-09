import type { StoreAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
 */
export const STORE_PERMISSIONS = {
  manageProducts: 'store.manageProducts',
  manageInventory: 'store.manageInventory',
  manageStoreSettings: 'store.manageStoreSettings',
  manageOrders: 'store.manageOrders',
} as const satisfies Record<keyof StoreAccess, string>
