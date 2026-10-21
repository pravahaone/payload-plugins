/** Returns the cache tag a global is read under; a save purges every locale. */
export const globalTag = (slug: string): string => `global_${slug}`
