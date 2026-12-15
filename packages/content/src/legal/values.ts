import { LEGAL_FEATURE_BLOCK } from '../collections/legal-documents/legal-feature'
import { LEGAL_PLACEHOLDER_BLOCK } from '../collections/legal-documents/legal-placeholder'
import { LEGAL_VALUE_BLOCK } from '../collections/legal-documents/legal-value'

type Node = {
  children?: Node[]
  fields?: Record<string, unknown>
  text?: string
  type?: string
}

/** A value a legal document states, by name, as the text holds it. */
export type StatedValue = { name: string; value: string }

/**
 * What keeps a body from being published: a placeholder, and the values
 * still empty or in brackets, by name.
 */
export type Unfinished = { placeholder: boolean; unfilled: string[] }

const isBlock = (node: Node, slug: string): boolean =>
  (node.type === 'inlineBlock' || node.type === 'block') &&
  node.fields?.blockType === slug

const getRoot = (body: unknown): Node | undefined =>
  (body as { root?: Node } | null | undefined)?.root

const visit = (node: Node, each: (node: Node) => void): void => {
  each(node)
  for (const child of node.children ?? []) visit(child, each)
}

/** Returns every node of a body, in the order its text has them. */
const getNodes = (body: unknown): Node[] => {
  const root = getRoot(body)
  const nodes: Node[] = []
  if (root) visit(root, (node) => nodes.push(node))
  return nodes
}

/** Returns every value a body states, in the order its text does. */
export const getStatedValues = (body: unknown): StatedValue[] =>
  getNodes(body).flatMap((node) => {
    if (!isBlock(node, LEGAL_VALUE_BLOCK)) return []
    const { name, value } = node.fields ?? {}
    return typeof name === 'string' && name
      ? [{ name, value: typeof value === 'string' ? value : '' }]
      : []
  })

/** Returns the features a body's tags say it covers. */
export const getCoveredFeatures = (body: unknown): Set<string> =>
  new Set(
    getNodes(body).flatMap((node) => {
      const feature = node.fields?.feature
      return isBlock(node, LEGAL_FEATURE_BLOCK) &&
        typeof feature === 'string' &&
        feature
        ? [feature]
        : []
    }),
  )

/**
 * Returns whether a value is not filled yet: empty, or still the starting
 * text's bracket.
 */
const isUnfilled = (value: string): boolean =>
  value.trim() === '' || /^\[.*\]$/.test(value.trim())

/**
 * Returns what keeps a body from being published: a placeholder block, and
 * each value it states that is empty or still in brackets (a setting that
 * no longer applies leaves its value empty, so the sentence stating it
 * goes).
 */
export const getUnfinished = (body: unknown): Unfinished => {
  const unfilled = new Set<string>()
  for (const { name, value } of getStatedValues(body)) {
    if (isUnfilled(value)) unfilled.add(name)
  }
  return {
    placeholder: getNodes(body).some((node) =>
      isBlock(node, LEGAL_PLACEHOLDER_BLOCK),
    ),
    unfilled: [...unfilled],
  }
}

/**
 * Returns a copy of the body with each value named in `values` stated as
 * given there, the rest as they were.
 */
export const replaceStatedValues = <T>(
  body: T,
  values: ReadonlyMap<string, string>,
): T => {
  const restate = (node: Node): Node => {
    const name = node.fields?.name
    const fields =
      isBlock(node, LEGAL_VALUE_BLOCK) &&
      typeof name === 'string' &&
      values.has(name)
        ? { ...node.fields, value: values.get(name) }
        : node.fields
    return {
      ...node,
      ...(fields ? { fields } : {}),
      ...(node.children ? { children: node.children.map(restate) } : {}),
    }
  }
  const root = getRoot(body)
  return root ? { ...body, root: restate(root) } : body
}

/**
 * Returns a localized field read with `locale: 'all'`, by language; a field
 * read in one language is returned as one entry named `''`.
 */
export const splitByLocale = (value: unknown): [string, unknown][] =>
  value && typeof value === 'object' && !('root' in value)
    ? Object.entries(value)
    : [['', value]]
