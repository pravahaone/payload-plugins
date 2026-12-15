import type { FieldHook } from 'payload'

/**
 * Sets `publishedAt` at the save that publishes, through any API, unless
 * one was given.
 */
export const setPublishedAt: FieldHook = ({ siblingData, value }) =>
  siblingData._status === 'published' && !value ? new Date() : value
