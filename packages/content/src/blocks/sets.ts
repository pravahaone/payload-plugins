import type { Block, BlockSlug, Config } from 'payload'

import { contentRegistry, type ContentRegistry } from '../registry'

/**
 * The name of a block set, a place blocks go: a page's layout, a post's
 * rich text, the footer's rich text, a header panel's widget. An app may
 * name a set of its own for a blocks field of its own.
 */
export type BlockSetName = 'footer' | 'page' | 'panel' | 'post' | (string & {})

/** A block and the sets it is offered in. */
export type BlockRegistration = {
  block: Block
  sets: readonly BlockSetName[]
}

/**
 * Register a module's blocks: defined once, in Payload's
 * `config.blocks`, by the owning module, and offered in the sets named; a field
 * names a set (`blockSet`), never a list of blocks. So a module adds a block to
 * the page builder without the content module knowing, and the client config
 * and generated types carry each block once. Registering a slug again adds to
 * its sets; a second, different block under a taken slug stops the boot.
 */
export const registerBlocks = (
  config: Config,
  module: string,
  registrations: readonly BlockRegistration[],
): Config => {
  const { blocks } = contentRegistry(config)
  for (const { block, sets } of registrations) {
    const owner = blocks.owners.get(block.slug)
    const known = (config.blocks ?? []).find(({ slug }) => slug === block.slug)
    if (known && known !== block) {
      throw new Error(
        `Block "${block.slug}" is registered twice, differently (${owner ?? 'the config'}, ${module}). A block has one definition; give the second its own slug.`,
      )
    }
    if (!known) config.blocks = [...(config.blocks ?? []), block]
    if (!owner) blocks.owners.set(block.slug, module)
    for (const set of sets) {
      const slugs = slugsOf(blocks, set)
      if (!slugs.includes(block.slug)) slugs.push(block.slug)
    }
  }
  return config
}

const slugsOf = (
  blocks: ContentRegistry['blocks'],
  set: BlockSetName,
): string[] => {
  const existing = blocks.sets.get(set)
  if (existing) return existing
  const created: string[] = []
  blocks.sets.set(set, created)
  return created
}

/**
 * The blocks of a set, for a blocks field or a rich-text blocks feature:
 * `blocks: blockSet(config, 'page')`. The registry's own list, filling until
 * the last plugin has run, so a later module is in it when Payload reads it.
 */
export const blockSet = (config: Config, set: BlockSetName): BlockSlug[] => {
  const { blocks } = contentRegistry(config)
  blocks.read.add(set)
  return slugsOf(blocks, set) as BlockSlug[]
}

/**
 * Once every plugin has run: a set with blocks in it that no field reads is
 * a misspelled set, and its blocks would be offered nowhere without a word.
 */
export const checkBlockSets = (registry: ContentRegistry): void => {
  const { read, sets } = registry.blocks
  const unread = [...sets.entries()]
    .filter(([set, slugs]) => slugs.length > 0 && !read.has(set))
    .map(([set, slugs]) => `${set} (${slugs.join(', ')})`)
  if (unread.length > 0) {
    throw new Error(
      `Blocks are registered into sets no field reads: ${unread.join('; ')}. The sets in use are: ${[...read].sort().join(', ') || 'none'}.`,
    )
  }
}
