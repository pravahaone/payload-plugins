import type { Block, Field, RichTextField, SanitizedConfig, Tab } from 'payload'
import {
  fieldAffectsData,
  fieldShouldBeLocalized,
  tabHasName,
} from 'payload/shared'

import type { FieldSchema, TranslationSchema } from './schema'

/**
 * Returns which fields of a collection or global the job translates, read
 * from the sanitized field config as Payload's copy-to-locale reads it. A
 * `text`, `textarea` or `richText` field is translated where it says
 * `localized: true` itself, wherever it sits: inside a localized container
 * the flag marks text that differs by locale, as opposed to a code.
 *
 * Rich text is translated whole, its blocks' fields read from the Lexical
 * adapter's `getSubFields`. Groups, arrays, blocks and named tabs keep the
 * fields beneath them; rows, collapsibles and unnamed tabs are flattened. A
 * container `fieldShouldBeLocalized` says is stored per locale is marked
 * and filled whole where the target locale has none. A localized field
 * marked `custom: { translate: false }` is left out.
 */
export const buildTranslationSchema = (
  fields: Field[],
  config: SanitizedConfig,
  parentIsLocalized = false,
): TranslationSchema => {
  const schema: TranslationSchema = {}
  /**
   * Returns whether a leaf is translated: it says `localized: true` itself
   * and is not marked `custom: { translate: false }`.
   */
  const perLocale = (field: Field | Tab): boolean =>
    'localized' in field && Boolean(field.localized) && !markedOff(field)
  /** Returns whether a container is stored per locale, and so filled whole. */
  const storedPerLocale = (field: Field | Tab): boolean =>
    !parentIsLocalized && fieldShouldBeLocalized({ field, parentIsLocalized })
  for (const field of fields) {
    if (markedOff(field)) continue
    switch (field.type) {
      case 'row':
      case 'collapsible':
        Object.assign(
          schema,
          buildTranslationSchema(field.fields, config, parentIsLocalized),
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
            buildTranslationSchema(field.fields, config, parentIsLocalized),
          )
          break
        }
        const inner = buildTranslationSchema(
          field.fields,
          config,
          perLocale(field),
        )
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
        const inner = buildTranslationSchema(
          field.fields,
          config,
          perLocale(field),
        )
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

/** Returns whether a field or tab is marked `custom: { translate: false }`. */
const markedOff = (field: Field | Tab): boolean =>
  'custom' in field &&
  (field.custom as { translate?: unknown } | undefined)?.translate === false

/**
 * Returns a tab's translatable fields: under its name, like a group's, for
 * a named tab, and flattened for an unnamed one.
 */
const deriveTab = (
  tab: Tab,
  config: SanitizedConfig,
  parentIsLocalized: boolean,
): TranslationSchema => {
  if (!tabHasName(tab)) {
    return buildTranslationSchema(tab.fields, config, parentIsLocalized)
  }
  const own = fieldShouldBeLocalized({ field: tab, parentIsLocalized })
  const inner = buildTranslationSchema(
    tab.fields,
    config,
    parentIsLocalized || own,
  )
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

/**
 * Returns each block's translatable fields by its slug; a block given by
 * slug is read from the config's `blocks`.
 */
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
    const inner = buildTranslationSchema(
      block.fields,
      config,
      parentIsLocalized,
    )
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
