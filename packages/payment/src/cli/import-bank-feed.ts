import { createPayloadRequest, strictObject } from 'payload'
import { defineCLICommand } from 'payload/cli'

import { importBankFeed } from '../feed/bank-feed'
import { getPaymentOptions } from '../options'

/**
 * The `payload payment:import-bank-feed` command, which reads the app's bank
 * feed into the payments inbox now, as the scheduled job does. Reading an
 * unchanged feed records nothing.
 */
export const importBankFeedCommand = defineCLICommand({
  description: 'Read the bank feed into the payments inbox now.',
  examples: ['payload payment:import-bank-feed'],
  input: strictObject({}),
  handler: async ({ getPayload }) => {
    const payload = await getPayload()
    const feed = getPaymentOptions(payload).bank.feed
    if (!feed) {
      payload.logger.error('This app reads no bank feed.')
      return 1
    }
    const result = await importBankFeed({
      feed,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    payload.logger.info(
      `${result.created.length} new, ${result.duplicates} already recorded, ${result.unrecognized} other credits passed over; ${result.applied.length} matched a member’s reported number and were allocated; ${result.setAside} voided and set aside, ${result.raised} voided after allocation and raised.`,
    )
    return {
      result: {
        applied: result.applied.length,
        created: result.created.length,
        duplicates: result.duplicates,
        raised: result.raised,
        setAside: result.setAside,
        unrecognized: result.unrecognized,
      },
    }
  },
})
