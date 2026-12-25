import { expect, it, vi } from 'vitest'

import type { LexicalRichTextAdapter } from '@payloadcms/richtext-lexical'
import type { Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import type { ContentAccess } from '@pravahaone/payload-content'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const findField = (
  fields: readonly Field[],
  name: string,
): Field | undefined => {
  for (const field of fields) {
    if (fieldAffectsData(field) && field.name === name) return field
    const inner = fieldHasSubFields(field)
      ? field.fields
      : field.type === 'tabs'
        ? field.tabs.flatMap((tab) => tab.fields)
        : []
    const found = findField(inner, name)
    if (found) return found
  }
  return undefined
}

/** Whether a post's text and an entry's text take footnotes in an app. */
const offersFootnotes = async (footnotes?: boolean) => {
  // Content's block configs are changed in place by the first build.
  vi.resetModules()
  const { postgresAdapter } = await import('@payloadcms/db-postgres')
  const { lexicalEditor } = await import('@payloadcms/richtext-lexical')
  const { buildConfig } = await import('payload')
  const { content } = await import('@pravahaone/payload-content')
  const { CONTENT_PERMISSIONS } =
    await import('@pravahaone/payload-content/roles')
  const { publicationPlugin } = await import('../src')
  const config = await buildConfig({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
    ],
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/not-opened' },
    }),
    editor: lexicalEditor(),
    plugins: [
      ...content({
        access: Object.fromEntries(
          Object.keys(CONTENT_PERMISSIONS).map((key) => [key, () => true]),
        ) as unknown as ContentAccess,
        ...(footnotes === undefined ? {} : { footnotes }),
        notify: { legal: () => [] },
      }),
      publicationPlugin({
        access: {
          deletePublicationFiles: () => true,
          managePublicationFiles: () => true,
          managePublications: () => true,
          readRestrictedPublications: () => true,
        },
      }),
    ],
    secret: 'test-only-secret',
  })
  const offers = (collection: string, name: string) => {
    const { fields } = config.collections.find(
      ({ slug }) => slug === collection,
    )!
    const { editor } = findField(fields, name) as {
      editor: LexicalRichTextAdapter
    }
    const props = editor.editorConfig.resolvedFeatureMap.get('blocks')
      ?.sanitizedServerFeatureProps as
      | undefined
      | { inlineBlocks?: { slug: string }[] }
    return (props?.inlineBlocks ?? []).some(({ slug }) => slug === 'footnote')
  }
  return {
    entry: offers('publication-entries', 'body'),
    post: offers('posts', 'content'),
  }
}

it('offers footnotes in posts and entries only where the option is on', async () => {
  expect(await offersFootnotes()).toEqual({ entry: false, post: false })
  expect(await offersFootnotes(true)).toEqual({ entry: true, post: true })
})
