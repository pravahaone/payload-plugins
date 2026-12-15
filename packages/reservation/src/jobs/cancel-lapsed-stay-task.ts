import {
  isolateObjectProperty,
  type CollectionAfterChangeHook,
  type TaskConfig,
} from 'payload'

import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import { getReservationOptions } from '../options'
import { RESERVATIONS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/** The task that lets a stay request nobody answered lapse. */
const CANCEL_LAPSED_STAY_TASK = 'reservationCancelLapsedStay'

/**
 * Queues a stay request to lapse `deadlines.pendingStayHours` after it is made,
 * where the app sets that, so a request nobody answers does not hold a room
 * forever. A stay booked with a registration follows the registration and never
 * lapses.
 */
export const queueStayLapse: CollectionAfterChangeHook<Reservation> = async ({
  doc,
  operation,
  req,
}) => {
  const hours = getReservationOptions(req.payload).deadlines.pendingStayHours
  if (operation !== 'create' || hours === null || doc.registration) return doc
  if (doc.status !== 'pending') return doc
  await req.payload.jobs.queue({
    input: { id: String(doc.id) },
    overrideAccess: true,
    req,
    task: CANCEL_LAPSED_STAY_TASK,
    waitUntil: new Date(Date.now() + hours * 60 * 60 * 1000),
  } as never)
  return doc
}

/**
 * The task that cancels a stay request still pending when its time is up, which
 * frees its room and tells its guest and the location's staff as for any
 * cancelled stay; one confirmed or cancelled meanwhile is left as it is.
 */
export const cancelLapsedStayTask: TaskConfig<{
  input: { id: string }
  output: { lapsed: boolean }
}> = {
  slug: CANCEL_LAPSED_STAY_TASK,
  inputSchema: [{ name: 'id', type: 'text', required: true }],
  outputSchema: [{ name: 'lapsed', type: 'checkbox' }],
  retries: 2,
  handler: async ({ input, req }) => ({
    // Read under the stay's row lock, so a coordinator's confirmation
    // made meanwhile is either seen or waits for this.
    output: {
      lapsed: await withTransaction(req, async () => {
        const found = await lockRow(req, {
          collection: RESERVATIONS_SLUG,
          id: input.id,
        }).then(
          () => true,
          (error: unknown) => {
            // A stay deleted since it was queued has nothing to lapse.
            if ((error as { status?: number }).status === 404) return false
            throw error
          },
        )
        const stay = found
          ? ((await req.payload.findByID({
              collection: RESERVATIONS_SLUG,
              depth: 0,
              id: input.id,
              overrideAccess: true,
              req,
            })) as Reservation)
          : null
        if (stay?.status !== 'pending') return false
        await req.payload.update({
          collection: RESERVATIONS_SLUG,
          // The self-service deadline is for guests; a request nobody
          // answered lapses whenever its time is up.
          context: { lapsedRequest: true, skipReservationHooks: true },
          data: { status: 'cancelled' },
          depth: 0,
          id: stay.id,
          overrideAccess: true,
          req: isolateObjectProperty(req, 'context'),
        })
        return true
      }),
    },
  }),
}
