import type { BasePayload, PayloadRequest } from 'payload'

import { getSubscriptionOptions } from '../options'

/**
 * Returns the sender's name and address lines as the `postalAddress` option
 * gives them: empty where it is not set or gives no address (a name alone is
 * not an address), undefined where the read throws, which is logged.
 */
export const readPostalAddressLines = async (
  payload: BasePayload,
  req?: PayloadRequest,
): Promise<string[] | undefined> => {
  const read = getSubscriptionOptions(payload).postalAddress
  if (!read) return []
  try {
    const found = await read(payload, req)
    const lines = [found?.name, ...(found?.addressLines ?? [])]
      .map((line) => line?.trim())
      .filter((line): line is string => Boolean(line))
    return lines.length > 1 ? lines : []
  } catch (err) {
    payload.logger.warn({ err }, 'could not read the postal address for mail')
    return undefined
  }
}

/**
 * Returns the lines an issue's footer prints for its sender: the name, then
 * the address. Empty where the `postalAddress` option is not set, gives no
 * address, or throws; a failed read is logged and never stops a send.
 */
export const getPostalAddressLines = async (
  payload: BasePayload,
  req?: PayloadRequest,
): Promise<string[]> => (await readPostalAddressLines(payload, req)) ?? []
