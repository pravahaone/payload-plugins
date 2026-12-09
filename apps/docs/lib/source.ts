import { llms, loader } from 'fumadocs-core/source'
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons'
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema'
import { defineDocs } from 'fumadocs-mdx/macro'

/** The authored guides and the generated reference, under `/docs`. */
const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Compiled with the entry, so a page reads its table of contents directly.
    async: false,
    schema: pageSchema,
    postprocess: { includeProcessedMarkdown: true },
  },
  meta: { schema: metaSchema },
})

export const source = loader({
  baseUrl: '/docs',
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
})

/** The path the site is served under, which a page's own address lacks. */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${basePath}${page.url})

${await page.data.getText('processed')}`,
  renderUrl: (item) => `${basePath}${item.url}`,
})
