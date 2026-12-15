import { DEFAULT_STATUS_MACHINE } from 'payload-reserve'

import type { BasePayload } from 'payload'

/**
 * Returns the stay statuses that hold a room, as `payload-reserve` resolved
 * them for this config (it keeps them on `admin.custom` for the admin panel);
 * its defaults where it did not run.
 */
export const getBlockingStatuses = (payload: Pick<BasePayload, 'config'>) =>
  (
    payload.config.admin?.custom?.reservationStatusMachine as
      | { blockingStatuses?: string[] }
      | undefined
  )?.blockingStatuses ?? DEFAULT_STATUS_MACHINE.blockingStatuses
