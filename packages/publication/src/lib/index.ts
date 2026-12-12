/**
 * The plugin's pure helpers, which need no Payload instance and no React.
 *
 * @packageDocumentation
 */
export { buildEpub } from '../epub/build'
export { richTextToXhtml } from '../epub/html'
export { extractHeadings, type Heading } from './headings'
export { PAGE_SEGMENT, publicationPath, SERIES_SEGMENT } from './paths'
export {
  childrenOf,
  entryNumbers,
  entryTree,
  flattenTree,
  type EntryNode,
} from './tree'
