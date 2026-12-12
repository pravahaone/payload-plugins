import type { FieldHook } from 'payload'

/**
 * Sets `publishedAt` at the save that publishes, through any API, unless
 * one was given.
 */
export const setWhenPublished: FieldHook = ({ siblingData, value }) =>
  siblingData._status === 'published' && !value ? new Date() : value
