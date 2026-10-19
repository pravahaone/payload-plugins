import type { Block, Field, RichTextField, SanitizedConfig, Tab } from 'payload'
import {
  fieldAffectsData,
  fieldShouldBeLocalized,
  tabHasName,
} from 'payload/shared'

import type { FieldSchema, TranslationSchema } from './schema'

/**
 * Which leaves of a document the job translates, read from the sanitized
 * field config rather than declared by hand (Payload's own copy-to-locale and its v4 guidance decide localization the
 * same way): a `text`, `textarea` or `richText` field is a leaf where it
 * says `localized: true` itself, wherever it sits: beneath a localized
 * container or inside a block a localized rich text embeds, Payload stores
 * the whole value once per locale and the flag on a leaf there is the
 * author's word that the text differs by locale rather than being an
 * identifier or a code (v4 keeps the flag on nested fields for exactly this
 * reading). A rich-text leaf is translated whole, its embedded blocks'
 * fields read from the Lexical adapter's own `getSubFields`. Groups, arrays
 * and blocks carry the leaves beneath them; rows, collapsibles and unnamed
 * tabs are flattened, since they hold no data of their own. A container
 * that `fieldShouldBeLocalized` says is stored per locale is marked and
 * filled whole where the target locale has none. A field a site does
 * not want translated is one it did not localize, or, for the rare
 * localized field a machine must not fill (a proper noun an editor renders
 * by hand), one marked `custom: { translate: false }`, Payload's extension
 * point on a field.
 */
export const deriveSchema = (
  fields: Field[],
  config: SanitizedConfig,
  parentIsLocalized = false,
): TranslationSchema => {
  const schema: TranslationSchema = {}
  /** Whether a leaf is translated: it says `localized: true` itself, wherever it sits, and is not marked off. */
  const perLocale = (field: Field | Tab): boolean =>
    'localized' in field && Boolean(field.localized) && !markedOff(field)
  /** Whether this container is the one stored per locale, and so filled whole. */
  const storedPerLocale = (field: Field | Tab): boolean =>
    !parentIsLocalized && fieldShouldBeLocalized({ field, parentIsLocalized })
  for (const field of fields) {
    if (markedOff(field)) continue
    switch (field.type) {
      case 'row':
      case 'collapsible':
        Object.assign(
          schema,
          deriveSchema(field.fields, config, parentIsLocalized),
        )
        break
      case 'tabs':
        for (const tab of field.tabs) {
          Object.assign(schema, deriveTab(tab, config, parentIsLocalized))
        }
        break
      case 'group': {
        if (!fieldAffectsData(field) || !field.name) {
          Object.assign(
            schema,
            deriveSchema(field.fields, config, parentIsLocalized),
          )
          break
        }
        const inner = deriveSchema(field.fields, config, perLocale(field))
        if (Object.keys(inner).length) {
          schema[field.name] = {
            kind: 'group',
            fields: inner,
            ...(storedPerLocale(field) ? { localized: true } : {}),
          }
        }
        break
      }
      case 'array': {
        const inner = deriveSchema(field.fields, config, perLocale(field))
        if (Object.keys(inner).length) {
          schema[field.name] = {
            kind: 'array',
            fields: inner,
            ...(storedPerLocale(field) ? { localized: true } : {}),
          }
        }
        break
      }
      case 'blocks': {
        const blocks = deriveBlocks(field.blocks, config, perLocale(field))
        if (Object.keys(blocks).length) {
          schema[field.name] = {
            kind: 'blocks',
            blocks,
            ...(storedPerLocale(field) ? { localized: true } : {}),
          }
        }
        break
      }
      case 'text':
      case 'textarea':
        if (perLocale(field)) {
          schema[field.name] = { kind: 'text' }
        }
        break
      case 'richText':
        if (perLocale(field)) {
          const blocks = lexicalBlocks(field, config)
          schema[field.name] = {
            kind: 'richText',
            ...(Object.keys(blocks).length ? { blocks } : {}),
          }
        }
        break
      default:
        break
    }
  }
  return schema
}

/** A field or tab told to stay out of the job: `custom: { translate: false }`. */
const markedOff = (field: Field | Tab): boolean =>
  'custom' in field &&
  (field.custom as { translate?: unknown } | undefined)?.translate === false

/** A named tab holds data under its name, like a group; an unnamed one is flattened. */
const deriveTab = (
  tab: Tab,
  config: SanitizedConfig,
  parentIsLocalized: boolean,
): TranslationSchema => {
  if (!tabHasName(tab)) {
    return deriveSchema(tab.fields, config, parentIsLocalized)
  }
  const own = fieldShouldBeLocalized({ field: tab, parentIsLocalized })
  const inner = deriveSchema(tab.fields, config, parentIsLocalized || own)
  return Object.keys(inner).length
    ? {
        [tab.name]: {
          kind: 'group',
          fields: inner,
          ...(own ? { localized: true } : {}),
        },
      }
    : {}
}

/** Each block's own leaves, a block referenced by slug read from the config's block set. */
const deriveBlocks = (
  blocks: (Block | string)[],
  config: SanitizedConfig,
  parentIsLocalized: boolean,
): Record<string, Record<string, FieldSchema>> => {
  const out: Record<string, Record<string, FieldSchema>> = {}
  for (const entry of blocks) {
    const block =
      typeof entry === 'string'
        ? config.blocks?.find((candidate) => candidate.slug === entry)
        : entry
    if (!block) continue
    const inner = deriveSchema(block.fields, config, parentIsLocalized)
    if (Object.keys(inner).length) out[block.slug] = inner
  }
  return out
}

/**
 * The sanitized features of the Lexical adapter, as far as they give a
 * node's sub-fields by node type.
 */
type SubFieldFeatures = {
  getSubFields?: Map<
    string,
    (args: { node: unknown; req: unknown }) => Field[] | null | undefined
  >
}

/**
 * Returns the blocks a rich-text field may embed, read from the adapter the
 * field was sanitized with: asked for the sub-fields of no node, the block
 * and inline-block features answer with a `blocks` field carrying every
 * block they were configured with. Inside a localized document every leaf
 * is that locale's, so the blocks' fields are read as under a localized
 * parent.
 */
const lexicalBlocks = (
  field: RichTextField,
  config: SanitizedConfig,
): Record<string, Record<string, FieldSchema>> => {
  const features = (
    field.editor as
      | { editorConfig?: { features?: SubFieldFeatures } }
      | undefined
  )?.editorConfig?.features
  const out: Record<string, Record<string, FieldSchema>> = {}
  for (const nodeType of ['block', 'inlineBlock']) {
    const subFields = features?.getSubFields?.get(nodeType)
    const carrier = subFields?.({ node: undefined, req: undefined }) ?? []
    for (const entry of carrier) {
      if (entry.type === 'blocks') {
        Object.assign(out, deriveBlocks(entry.blocks, config, true))
      }
    }
  }
  return out
}
