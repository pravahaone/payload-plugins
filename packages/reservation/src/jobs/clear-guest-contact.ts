import type { TaskConfig } from 'payload'

import { getReservationOptions } from '../options'
import { clearHostedGuestContact } from '../server/hosted-guests'

/**
 * The slug of the task that clears hosted guests' contact details once kept
 * long enough.
 */
const CLEAR_GUEST_CONTACT_TASK = 'reservationClearGuestContact'

/**
 * The daily task that clears the contact details of hosted guests whose
 * bookings ended `retention.hostedGuestContactDays` ago (365 by default;
 * `false` keeps them). The names stay with the booking.
 */
export const clearGuestContactTask: TaskConfig<{
  input: Record<string, never>
  output: { cleared: number }
}> = {
  slug: CLEAR_GUEST_CONTACT_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'cleared', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 10 4 * * *', queue: 'default' }],
  handler: async ({ req: { payload } }) => {
    const days = getReservationOptions(payload).retention.hostedGuestContactDays
    if (days === false) return { output: { cleared: 0 } }
    const endedBefore = new Date(Date.now() - days * 86_400_000)
    return {
      output: {
        cleared: await clearHostedGuestContact({ endedBefore, payload }),
      },
    }
  },
}
