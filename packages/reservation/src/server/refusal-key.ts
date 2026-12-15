import { APIError } from 'payload'

/**
 * Returns the message key of a refusal made with `createRefusalError`, or
 * `undefined` for another error.
 */
export const getRefusalKey = (error: unknown): string | undefined =>
  error instanceof APIError
    ? (error.data as { refusal?: { key?: string } } | undefined)?.refusal?.key
    : undefined
