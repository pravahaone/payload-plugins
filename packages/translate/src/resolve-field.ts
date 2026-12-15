import {
  hasLexicalContent,
  translateLexicalDoc,
  translateValue,
} from './lexical'
import type { FieldSchema } from './schema'

export type Translate = (text: string) => Promise<string>

export type ResolveResult = { changed: boolean; value: unknown }

/**
 * Whether empty leaves are filled (`'fill'`) or every leaf is translated
 * anew (`'refresh'`).
 */
export type ResolveMode = 'fill' | 'refresh'

/**
 * Returns whether anything of a field is left to translate and, if so, its
 * whole new value, from the source value in the default locale and the
 * value the target locale holds, read with `fallbackLocale: false`.
 *
 * With `mode` `'fill'`, a value the target locale holds is never
 * overwritten, whoever wrote it; only empty leaves are filled. `'refresh'`
 * translates every leaf the source has. Rich text is one leaf, and so is a
 * group, array or blocks field that is itself localized; a shared
 * container is filled leaf by leaf, since each localized leaf in it is
 * stored on its own.
 *
 * A changed field returns its whole value, never a sparse patch: the Local
 * API's `update()` replaces each field it is given, so a partial array or
 * group would drop the field's shared data.
 */
export async function resolveField(
  schema: FieldSchema,
  source: unknown,
  existing: unknown,
  translate: Translate,
  mode: ResolveMode = 'fill',
): Promise<ResolveResult> {
  const refresh = mode === 'refresh'
  switch (schema.kind) {
    case 'text': {
      if (
        typeof source === 'string' &&
        source.trim() &&
        (refresh || !existing)
      ) {
        return { changed: true, value: await translate(source) }
      }
      return { changed: false, value: existing }
    }

    case 'richText': {
      if (
        hasLexicalContent(source) &&
        (refresh || !hasLexicalContent(existing))
      ) {
        return {
          changed: true,
          value: await translateLexicalDoc(
            source,
            schema.blocks ?? {},
            translate,
          ),
        }
      }
      return { changed: false, value: existing }
    }

    case 'group': {
      if (schema.localized)
        return wholeOrKept(schema, source, existing, translate, refresh)
      const src = (source ?? {}) as Record<string, unknown>
      const ex = (existing ?? {}) as Record<string, unknown>
      const out: Record<string, unknown> = { ...ex }
      let changed = false

      for (const [key, sub] of Object.entries(schema.fields)) {
        const result = await resolveField(
          sub,
          src[key],
          ex[key],
          translate,
          mode,
        )
        if (result.changed) {
          out[key] = result.value
          changed = true
        }
      }

      return { changed, value: out }
    }

    case 'array': {
      if (schema.localized)
        return wholeOrKept(schema, source, existing, translate, refresh)
      const src = Array.isArray(source) ? source : []
      const ex = Array.isArray(existing) ? existing : []
      const out = ex.map((item) => item)
      let changed = false

      for (let i = 0; i < ex.length; i++) {
        const srcItem = src[i] as Record<string, unknown> | undefined
        if (!srcItem) continue

        const exItem = (ex[i] ?? {}) as Record<string, unknown>
        const patched: Record<string, unknown> = { ...exItem }
        let itemChanged = false

        for (const [key, sub] of Object.entries(schema.fields)) {
          const result = await resolveField(
            sub,
            srcItem[key],
            exItem[key],
            translate,
            mode,
          )
          if (result.changed) {
            patched[key] = result.value
            itemChanged = true
          }
        }

        if (itemChanged) {
          out[i] = patched
          changed = true
        }
      }

      return { changed, value: out }
    }

    case 'blocks': {
      if (schema.localized)
        return wholeOrKept(schema, source, existing, translate, refresh)
      const src = Array.isArray(source) ? source : []
      const ex = Array.isArray(existing) ? existing : []
      const out = ex.map((item) => item)
      let changed = false

      for (let i = 0; i < ex.length; i++) {
        const exItem = ex[i] as Record<string, unknown>
        const srcItem = src[i] as Record<string, unknown> | undefined
        const blockType = exItem?.blockType as string | undefined
        const blockSchema = blockType ? schema.blocks[blockType] : undefined
        if (!srcItem || !blockSchema) continue

        const patched: Record<string, unknown> = { ...exItem }
        let itemChanged = false

        for (const [key, sub] of Object.entries(blockSchema)) {
          const result = await resolveField(
            sub,
            srcItem[key],
            exItem[key],
            translate,
            mode,
          )
          if (result.changed) {
            patched[key] = result.value
            itemChanged = true
          }
        }

        if (itemChanged) {
          out[i] = patched
          changed = true
        }
      }

      return { changed, value: out }
    }
  }
}

/**
 * Returns whether a container's value is empty for the target locale:
 * nothing, an empty object, or no rows.
 */
const isEmpty = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'object' && Object.keys(value as object).length === 0)

/**
 * Resolves a container stored once per locale: the target's value is kept
 * whole where it has one; where it has none, or on a refresh, the source's
 * is translated leaf by leaf into a new value.
 */
const wholeOrKept = async (
  schema: FieldSchema,
  source: unknown,
  existing: unknown,
  translate: Translate,
  refresh: boolean,
): Promise<ResolveResult> =>
  !isEmpty(source) && (refresh || isEmpty(existing))
    ? {
        changed: true,
        value: await translateValue(schema, source, translate, true),
      }
    : { changed: false, value: existing }
