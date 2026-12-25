import { getHeadingText } from './create-heading-anchors'

/** What is wrong with one heading, and the words it holds. */
export type OutlineProblem = {
  level: number
  /** `skipped` names the level that is missing before it. */
  missing?: number
  problem: 'empty' | 'level' | 'skipped'
  text: string
}

type Heading = Parameters<typeof getHeadingText>[0] & { tag: string }

/** Returns the headings of every rich text in `value`, in reading order. */
const headingsIn = (value: unknown): Heading[] => {
  if (typeof value !== 'object' || value === null) return []
  if ((value as { type?: unknown }).type === 'heading') {
    return [value as Heading]
  }
  return Object.values(value).flatMap(headingsIn)
}

/**
 * Returns what is wrong with the outline of a page or a post: a heading with
 * no text, one below the fourth level, and one that skips a level. The title
 * is the first level, so the first heading of a text is a second one.
 */
export const findOutlineProblems = (document: unknown): OutlineProblem[] => {
  let above = 1
  return headingsIn(document).flatMap((heading): OutlineProblem[] => {
    const level = Number(heading.tag.slice(1))
    const text = getHeadingText(heading)
    if (!text) return [{ level, problem: 'empty', text }]
    const missing = above + 1
    above = level
    if (level > 4) return [{ level, problem: 'level', text }]
    return level > missing ? [{ level, missing, problem: 'skipped', text }] : []
  })
}
