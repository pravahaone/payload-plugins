/**
 * Returns the path of a field beside the one at `path`: in its row, its
 * group, or at the top of the form.
 */
export const buildSiblingPath = (path: string, name: string): string => {
  const cut = path.lastIndexOf('.')
  return cut < 0 ? name : `${path.slice(0, cut)}.${name}`
}
