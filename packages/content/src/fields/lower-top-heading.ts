import type { FieldHook } from 'payload'

type Node = { children?: Node[]; tag?: string; type?: string }

const lower = (node: Node): Node => ({
  ...node,
  ...(node.type === 'heading' && node.tag === 'h1' ? { tag: 'h2' } : {}),
  ...(node.children ? { children: node.children.map(lower) } : {}),
})

/**
 * An `afterRead` hook that reads a rich text's `h1` as an `h2`, for a field
 * that does not offer the `h1`. Payload validates the whole document on every
 * save, so a stored one would refuse the save, and the panel's editor would
 * turn it into the lowest size it offers.
 */
export const lowerTopHeading: FieldHook = ({ value }) =>
  value?.root ? { ...value, root: lower(value.root) } : value
