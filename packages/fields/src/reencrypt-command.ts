import { strictObject } from 'payload'
import { defineCLICommand } from 'payload/cli'

import { reencryptFields } from './encrypted'

/**
 * The `payload fields:reencrypt` command, which writes every encrypted field
 * again under the first of its keys, after which the other keys can be
 * removed.
 */
export const reencryptCommand = defineCLICommand({
  description:
    'Write every encrypted field again under the first of its keys, so the others can be removed.',
  examples: ['payload fields:reencrypt'],
  input: strictObject({}),
  handler: async ({ getPayload, isJSON }) => {
    const payload = await getPayload()
    const result = await reencryptFields(payload)
    if (!isJSON) {
      payload.logger.info(
        `${result.written} value(s) written under the first key; ${result.unopened} no key opens, left as they are.`,
      )
    }
    return { result }
  },
})
