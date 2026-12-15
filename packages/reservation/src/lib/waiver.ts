import { getId } from '@pravahaone/shared'

/**
 * Returns whether a booking is asked to accept a waiver, and which document:
 * the first rule set decides, `none` asking for none and `ask` asking for the
 * first document named (`document` empty where none is); with no rule set, the
 * first document named is asked, and none asks for none. Rules and documents
 * each come most specific first: an event's before its location's; for a stay,
 * its location's rule before its type's, and its type's document before its
 * location's.
 */
export const resolveWaiver = ({
  documents,
  rules,
}: {
  documents: readonly unknown[]
  rules: readonly unknown[]
}): null | { document?: unknown } => {
  const rule = rules.find((each) => each === 'ask' || each === 'none')
  if (rule === 'none') return null
  const document = documents.find((each) => getId(each) !== undefined)
  return rule === 'ask' || document !== undefined ? { document } : null
}
