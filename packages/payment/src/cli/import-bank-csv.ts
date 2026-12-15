import { readFile } from 'node:fs/promises'

import { createPayloadRequest, strictObject, z } from 'payload'
import { defineCLICommand } from 'payload/cli'

import { importBankCsv, UnreadableExportError } from '../inbox/bank-csv-source'
import { getPaymentOptions } from '../options'

/**
 * The `payload payment:import-bank-csv <profile> <file>` command, which
 * reads a bank's activity export into the payments inbox, as the import
 * endpoint does. Reading the same file twice records nothing twice.
 */
export const importBankCsvCommand = defineCLICommand({
  description: 'Read a bank export into the payments inbox.',
  examples: ['payload payment:import-bank-csv example-bank ./activity.csv'],
  cli: {
    file: { type: 'argument', position: 1 },
    profile: { type: 'argument', position: 0 },
  },
  input: strictObject({
    file: z
      .string()
      .check(z.minLength(1), z.describe('The export, a CSV file.')),
    profile: z
      .string()
      .check(
        z.minLength(1),
        z.describe('The key of one of the app’s bank profiles.'),
      ),
  }),
  handler: async ({ args, getPayload }) => {
    const payload = await getPayload()
    const profiles = getPaymentOptions(payload).bank.profiles
    const profile = profiles.get(args.profile)
    if (!profile) {
      payload.logger.error(
        profiles.size === 0
          ? 'This app reads no bank’s export.'
          : `No bank profile "${args.profile}". Known: ${[...profiles.keys()].join(', ')}.`,
      )
      return 1
    }
    let result: Awaited<ReturnType<typeof importBankCsv>>
    try {
      result = await importBankCsv({
        csv: await readFile(args.file, 'utf8'),
        payload,
        profile,
        req: await createPayloadRequest({ payload }),
      })
    } catch (error) {
      // A refused export is the operator's to fix: say why, as for a profile
      // the app does not know, and not as a crash.
      if (!(error instanceof UnreadableExportError)) throw error
      payload.logger.error(error.message)
      return 1
    }
    payload.logger.info(
      `${result.created.length} new, ${result.duplicates} already recorded, ${result.unrecognized} other credits passed over, ${result.unreadable} rows not read; ${result.applied.length} matched a member’s reported number and were allocated.`,
    )
    return {
      result: {
        applied: result.applied.length,
        created: result.created.length,
        duplicates: result.duplicates,
        unrecognized: result.unrecognized,
        unreadable: result.unreadable,
      },
    }
  },
})
