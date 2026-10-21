/**
 * Ends draft mode for this browser by calling the route that clears it,
 * `/next/exit-preview` unless the app mounts it elsewhere. The caller
 * refreshes the route after.
 */
export const exitPreview = async (
  path = '/next/exit-preview',
): Promise<void> => {
  await fetch(path)
}
