type TextFieldSchema = { kind: 'text' }

/** A rich-text field; `blocks` maps an embedded block's slug to its fields. */
type RichTextFieldSchema = {
  kind: 'richText'
  blocks?: Record<string, Record<string, FieldSchema>>
}

/** A `group` field or a named tab, with its translatable sub-fields. */
type GroupFieldSchema = {
  kind: 'group'
  fields: Record<string, FieldSchema>
  localized?: boolean
}

/** An `array` field; `localized` where its rows are stored per locale. */
type ArrayFieldSchema = {
  kind: 'array'
  fields: Record<string, FieldSchema>
  localized?: boolean
}

/** A `blocks` field: `blockType` → that block's own translatable fields. */
type BlocksFieldSchema = {
  kind: 'blocks'
  blocks: Record<string, Record<string, FieldSchema>>
  localized?: boolean
}

/** A field with translatable text, or a container of such fields. */
export type FieldSchema =
  | TextFieldSchema
  | RichTextFieldSchema
  | GroupFieldSchema
  | ArrayFieldSchema
  | BlocksFieldSchema

/**
 * The translatable fields of one collection or global, by top-level field
 * name, in the shape of the field tree, built from the sanitized config by
 * `buildTranslationSchema` on every run. A `localized` container is stored
 * per locale and filled whole where the target has none; any other is
 * shared across locales and only its localized leaves are filled.
 */
export type TranslationSchema = Record<string, FieldSchema>
