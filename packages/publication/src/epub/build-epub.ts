import { strToU8, zipSync, type Zippable } from 'fflate'

import { escapeXml } from './rich-text-to-xhtml'

/** One chapter of the book: an entry, rendered. */
export type EpubChapter = {
  /** The chapter's XHTML body, already escaped. */
  body: string
  /** Nesting depth from 0, for the navigation document's outline. */
  depth: number
  id: string
  title: string
  /** The chapter's sections for the contents: its h2 headings, by anchor. */
  sections?: readonly { id: string; title: string }[]
  /** The author line, when the chapter has one. */
  byline?: string
}

export type EpubImage = {
  data: Uint8Array
  /** The path inside the content directory, such as `images/cover.jpg`. */
  href: string
  mimetype: string
}

export type EpubBook = {
  /**
   * The book's identifier, the same at every generation for one publication
   * and locale.
   */
  identifier: string
  language: string
  title: string
  authors: string[]
  /** A one-line description, when the publication has one. */
  description?: string
  /** The cover image, when there is one. */
  cover?: EpubImage
  images: EpubImage[]
  chapters: EpubChapter[]
  /** When the source last changed, for the package's `dcterms:modified`. */
  modified: Date
}

const STYLE = `body { font-family: serif; line-height: 1.5; margin: 1em; }
h1, h2, h3, h4 { font-family: sans-serif; line-height: 1.25; }
p.byline { font-style: italic; }
figure { margin: 1em 0; text-align: center; }
img { max-width: 100%; height: auto; }
blockquote { margin: 1em 2em; }`

/** Returns the file name of the chapter at `index`, from 0. */
export const getChapterFileName = (index: number) =>
  `chapter-${String(index + 1).padStart(3, '0')}.xhtml`

const xhtmlDocument = (language: string, title: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(language)}" lang="${escapeXml(language)}">
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${body}
</body>
</html>
`

/**
 * Returns the navigation document: the chapters as a nested list, which
 * reading apps show as the table of contents. Depth comes from the entries'
 * tree; under each chapter come its sections, then its child chapters.
 */
const navigation = (book: EpubBook): string => {
  const { chapters } = book
  let index = 0
  const items = (depth: number): string => {
    let html = ''
    while (index < chapters.length && chapters[index]!.depth >= depth) {
      const at = index++
      const chapter = chapters[at]!
      const inner =
        (chapter.sections ?? [])
          .map(
            (section) =>
              `<li><a href="${getChapterFileName(at)}#${escapeXml(section.id)}">${escapeXml(section.title)}</a></li>`,
          )
          .join('') +
        (index < chapters.length && chapters[index]!.depth > depth
          ? items(depth + 1)
          : '')
      html += `<li><a href="${getChapterFileName(at)}">${escapeXml(chapter.title)}</a>${inner ? `<ol>${inner}</ol>` : ''}</li>`
    }
    return html
  }
  const list = items(0)
  return xhtmlDocument(
    book.language,
    book.title,
    `<nav epub:type="toc" id="toc"><h1>${escapeXml(book.title)}</h1>${list ? `<ol>${list}</ol>` : ''}</nav>`,
  )
}

const packageDocument = (book: EpubBook): string => {
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="style" href="style.css" media-type="text/css"/>',
    ...book.chapters.map(
      (_, index) =>
        `<item id="chapter-${index + 1}" href="${getChapterFileName(index)}" media-type="application/xhtml+xml"/>`,
    ),
    ...(book.cover
      ? [
          `<item id="cover-image" href="${escapeXml(book.cover.href)}" media-type="${escapeXml(book.cover.mimetype)}" properties="cover-image"/>`,
          '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>',
        ]
      : []),
    ...book.images.map(
      (image, index) =>
        `<item id="image-${index + 1}" href="${escapeXml(image.href)}" media-type="${escapeXml(image.mimetype)}"/>`,
    ),
  ]
  const spine = [
    ...(book.cover ? ['<itemref idref="cover"/>'] : []),
    '<itemref idref="nav"/>',
    ...book.chapters.map(
      (_, index) => `<itemref idref="chapter-${index + 1}"/>`,
    ),
  ]
  const creators = book.authors.map(
    (author, index) =>
      `<dc:creator id="creator-${index + 1}">${escapeXml(author)}</dc:creator>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${escapeXml(book.language)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="pub-id">${escapeXml(book.identifier)}</dc:identifier>
<dc:title>${escapeXml(book.title)}</dc:title>
<dc:language>${escapeXml(book.language)}</dc:language>
${creators.join('\n')}
${book.description ? `<dc:description>${escapeXml(book.description)}</dc:description>` : ''}
<meta property="dcterms:modified">${book.modified.toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
</metadata>
<manifest>
${manifest.join('\n')}
</manifest>
<spine>
${spine.join('\n')}
</spine>
</package>
`
}

/**
 * Builds the ePub as the bytes of a zip whose first entry is the
 * uncompressed `mimetype`, then the container, the package document, the
 * navigation document, the stylesheet, the cover, the images and one XHTML
 * file per chapter.
 */
export const buildEpub = (book: EpubBook): Uint8Array => {
  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
</rootfiles>
</container>
`),
    'OEBPS/content.opf': strToU8(packageDocument(book)),
    'OEBPS/nav.xhtml': strToU8(navigation(book)),
    'OEBPS/style.css': strToU8(STYLE),
  }
  if (book.cover) {
    files[`OEBPS/${book.cover.href}`] = book.cover.data
    files['OEBPS/cover.xhtml'] = strToU8(
      xhtmlDocument(
        book.language,
        book.title,
        `<figure><img src="${escapeXml(book.cover.href)}" alt="${escapeXml(book.title)}"/></figure>`,
      ),
    )
  }
  for (const image of book.images) files[`OEBPS/${image.href}`] = image.data
  book.chapters.forEach((chapter, index) => {
    const heading = `<h1>${escapeXml(chapter.title)}</h1>${
      chapter.byline ? `<p class="byline">${escapeXml(chapter.byline)}</p>` : ''
    }`
    files[`OEBPS/${getChapterFileName(index)}`] = strToU8(
      xhtmlDocument(
        book.language,
        chapter.title,
        `${heading}\n${chapter.body}`,
      ),
    )
  })
  return zipSync(files)
}
