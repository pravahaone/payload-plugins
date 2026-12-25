import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { XMLValidator } from 'fast-xml-parser'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'

import { buildEpub, type EpubBook } from '../src/epub/build-epub'
import { getGlossaryUrl } from '../src/epub/get-glossary-url'
import { richTextToXhtml } from '../src/epub/rich-text-to-xhtml'
import { stripMissingImages } from '../src/jobs/generate-epub'
import { extractHeadings } from '../src/lib/headings'
import { body, heading, paragraph, SAMPLE_BODY, text } from './fixtures'

/** Headings in other scripts, and a passage marked with its language. */
const OTHER_SCRIPTS = body(
  heading('h2', 'প্রথম অধ্যায়'),
  heading('h2', 'الفصل الأول'),
  paragraph({ ...text('سلام'), $: { lang: 'ar' } }),
)

const book = (): EpubBook => ({
  authors: ['A. Writer', 'B. Editor'],
  chapters: [
    {
      body: richTextToXhtml(SAMPLE_BODY),
      depth: 0,
      id: '1',
      sections: [{ id: 'opening', title: 'Opening' }],
      title: 'Part one',
    },
    {
      body: '<p>Nested.</p>',
      byline: 'By C.',
      depth: 1,
      id: '2',
      title: 'Chapter 1 & more',
    },
    { body: '<p>Deeper.</p>', depth: 2, id: '3', title: 'Section' },
    {
      body: richTextToXhtml(OTHER_SCRIPTS),
      depth: 0,
      id: '4',
      sections: extractHeadings(OTHER_SCRIPTS).map((section) => ({
        id: section.id,
        title: section.text,
      })),
      title: 'Part two',
    },
  ],
  description: 'A test book',
  identifier: 'urn:pravaha:test:1',
  images: [],
  language: 'en',
  modified: new Date('2026-09-17T00:00:00Z'),
  title: 'Test <Book>',
})

describe('richTextToXhtml', () => {
  it('renders headings with derived anchors, marks, lists, quotes and rules through Payload’s converters, as well-formed XHTML', () => {
    const xhtml = richTextToXhtml(SAMPLE_BODY)
    expect(xhtml).toContain('<h2 id="opening">Opening</h2>')
    expect(xhtml).toContain('<h3 id="detail">Detail</h3>')
    expect(xhtml).toContain('<strong>bold</strong>')
    expect(xhtml).toContain('&amp; &lt;escaped&gt;')
    expect(xhtml).toMatch(
      /<ul[^>]*>\s*<li[^>]*>one<\/li>\s*<li[^>]*>two<\/li>\s*<\/ul>/,
    )
    expect(xhtml).toContain('<blockquote>A quoted line.</blockquote>')
    expect(xhtml).toContain('<hr />')
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)
  })

  it('numbers a repeated heading and embeds an upload the resolver knows', () => {
    const value = body(
      heading('h2', 'Notes'),
      heading('h2', 'Notes'),
      {
        fields: null,
        format: '',
        relationTo: 'media',
        type: 'upload',
        value: { id: 'm1', alt: 'A figure', filename: 'f.png' },
        version: 3,
      },
      {
        fields: null,
        format: '',
        relationTo: 'media',
        type: 'upload',
        value: { id: 'm2', alt: 'Missing', filename: 'g.png' },
        version: 3,
      },
    )
    const xhtml = richTextToXhtml(value, {
      image: (upload) =>
        upload.id === 'm1'
          ? { alt: 'A figure', href: 'images/1.png' }
          : undefined,
    })
    expect(xhtml).toContain('<h2 id="notes">Notes</h2>')
    expect(xhtml).toContain('<h2 id="notes-2">Notes</h2>')
    expect(xhtml).toContain(
      '<figure><img src="images/1.png" alt="A figure"/></figure>',
    )
    expect(xhtml).not.toContain('Missing')
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)
  })

  it('refers to each footnote’s note, which follows the text and leads back', () => {
    const footnote = (words: string) => ({
      fields: {
        blockType: 'footnote',
        id: words,
        note: body(paragraph(text(words))),
      },
      type: 'inlineBlock',
      version: 1,
    })
    const xhtml = richTextToXhtml(
      body(
        paragraph(text('One'), footnote('A & B'), text('.')),
        paragraph(text('Two'), footnote('Second')),
      ),
    )
    expect(xhtml).toContain(
      'One<a epub:type="noteref" role="doc-noteref" id="fnref.1" href="#fn.1"><sup>1</sup></a>.',
    )
    expect(xhtml).toMatch(
      /<aside epub:type="footnote" role="doc-footnote" id="fn\.1"><p[^>]*><a role="doc-backlink" href="#fnref\.1">1<\/a>\. A &amp; B<\/p><\/aside>/,
    )
    expect(xhtml.indexOf('id="fn.1"')).toBeGreaterThan(xhtml.indexOf('Two'))
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)
  })

  it('keeps the note of a footnote in a link, and leaves out an empty one', () => {
    const footnote = (note: unknown) => ({
      fields: { blockType: 'footnote', id: 'n', note },
      type: 'inlineBlock',
      version: 1,
    })
    const xhtml = richTextToXhtml(
      body(
        paragraph(text('One'), footnote(null), footnote(undefined), {
          children: [
            text('a book'),
            footnote(body(paragraph(text('A source')))),
          ],
          fields: { linkType: 'custom', url: 'https://example.org' },
          type: 'link',
          version: 3,
        }),
      ),
    )
    expect(xhtml).toMatch(/a book<\/a><a epub:type="noteref"[^>]*><sup>1</)
    expect(xhtml.match(/<aside/g)).toHaveLength(1)
    expect(xhtml).toContain('A source')
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)
  })

  it('writes a marked passage with its language', () => {
    const xhtml = richTextToXhtml(
      body(
        paragraph(text('He says '), {
          ...text('سلام & শান্তি', 1),
          $: { lang: 'ar' },
        }),
      ),
    )
    expect(xhtml).toContain(
      '<span lang="ar" xml:lang="ar" dir="auto"><strong>سلام &amp; শান্তি</strong></span>',
    )
    expect(xhtml).toContain('<p>He says <span')
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)
  })

  it('puts the caption of an image under it', () => {
    const image = (caption: unknown) =>
      richTextToXhtml(
        body({
          fields: null,
          format: '',
          relationTo: 'media',
          type: 'upload',
          value: { id: 'm1', alt: 'A figure', caption, filename: 'f.png' },
          version: 3,
        }),
        { image: () => ({ alt: 'A figure', href: 'images/1.png' }) },
      )
    const img = '<img src="images/1.png" alt="A figure"/>'

    const xhtml = image(body(paragraph(text('Salt & light, 1912'))))
    expect(xhtml).toBe(
      `<figure>${img}<figcaption><p>Salt &amp; light, 1912</p></figcaption></figure>`,
    )
    expect(XMLValidator.validate(`<body>${xhtml}</body>`)).toBe(true)

    // A picture that could not be fetched leaves its caption's words.
    expect(stripMissingImages(xhtml, new Set(['images/1.png']))).toBe(xhtml)
    expect(stripMissingImages(xhtml, new Set())).toBe(
      '<figure><figcaption><p>Salt &amp; light, 1912</p></figcaption></figure>',
    )
    expect(stripMissingImages(`<figure>${img}</figure>`, new Set())).toBe('')

    // No caption, or one an editor left empty, draws none.
    for (const none of [undefined, null, body(), body(paragraph())]) {
      expect(image(none)).toBe(`<figure>${img}</figure>`)
    }
  })
})

describe('buildEpub', () => {
  const bytes = buildEpub(book())
  const files = unzipSync(bytes)

  it('stores the mimetype first and uncompressed', () => {
    // The zip's first local header: signature, then the method at offset 8.
    expect(bytes.subarray(30, 38)).toEqual(new TextEncoder().encode('mimetype'))
    expect(bytes[8]).toBe(0)
    expect(strFromU8(files.mimetype!)).toBe('application/epub+zip')
  })

  it('writes every document as well-formed XML', () => {
    for (const [name, data] of Object.entries(files)) {
      if (!/\.(xml|opf|xhtml)$/.test(name)) continue
      expect(XMLValidator.validate(strFromU8(data)), name).toBe(true)
    }
  })

  it('lists every chapter in the manifest, the spine and the nested navigation', () => {
    const opf = strFromU8(files['OEBPS/content.opf']!)
    const nav = strFromU8(files['OEBPS/nav.xhtml']!)
    for (const index of [1, 2, 3, 4]) {
      expect(opf).toContain(`href="chapter-00${index}.xhtml"`)
      expect(opf).toContain(`<itemref idref="chapter-${index}"/>`)
    }
    expect(nav).toContain('Chapter 1 &amp; more')
    expect(nav.match(/<ol>/g)).toHaveLength(4)
  })

  it('lists a chapter’s sections in the navigation, before its child chapters', () => {
    const nav = strFromU8(files['OEBPS/nav.xhtml']!)
    expect(nav).toContain(
      '<li><a href="chapter-001.xhtml">Part one</a><ol><li><a href="chapter-001.xhtml#opening">Opening</a></li><li><a href="chapter-002.xhtml">',
    )
    expect(strFromU8(files['OEBPS/chapter-002.xhtml']!)).toContain(
      '<p class="byline">By C.</p>',
    )
  })

  it('links to a heading in any script', () => {
    const nav = strFromU8(files['OEBPS/nav.xhtml']!)
    const chapter = strFromU8(files['OEBPS/chapter-004.xhtml']!)
    for (const id of ['প্রথম-অধ্যায়', 'الفصل-الأول']) {
      expect(nav).toContain(`href="chapter-004.xhtml#${id}"`)
      expect(chapter).toContain(`<h2 id="${id}">`)
    }
  })

  /*
    Full EPUB 3 conformance needs epubcheck, a Java program. It runs when
    `EPUBCHECK_JAR` names its jar, and fails where that jar or Java does not
    run; without the variable this test is skipped, and says so.
  */
  const jar = process.env.EPUBCHECK_JAR
  const withEpubcheck = jar ? it : it.skip
  if (!jar)
    console.warn(
      'epub.test: EPUBCHECK_JAR not set; EPUB 3 conformance not checked.',
    )

  withEpubcheck(
    'passes epubcheck',
    () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'pravaha-epub-'))
      const file = path.join(dir, 'test.epub')
      writeFileSync(file, bytes)
      // epubcheck exits non-zero on any error and prints each to stderr.
      let report = ''
      try {
        execFileSync('java', ['-jar', jar!, file, '--quiet', '--error'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        report = String((error as { stderr?: string }).stderr || error)
      }
      expect(report).toBe('')
    },
    60_000,
  )
})

describe('links between entries in the book', () => {
  const linkTo = (id: string) =>
    body({
      children: [
        {
          children: [
            { format: 0, text: 'chapter two', type: 'text', version: 1 },
          ],
          fields: {
            doc: { relationTo: 'publication-entries', value: { id } },
            linkType: 'internal',
          },
          type: 'link',
          version: 3,
        },
      ],
      type: 'paragraph',
      version: 1,
    } as never)

  it('go to the chapter, and are drawn as words where the book has none', () => {
    const href = (doc: { value?: unknown }) =>
      (doc.value as { id?: string })?.id === 'two'
        ? 'chapter-002.xhtml'
        : undefined
    expect(richTextToXhtml(linkTo('two'), { href })).toContain(
      '<a href="chapter-002.xhtml">chapter two</a>',
    )
    const elsewhere = richTextToXhtml(linkTo('gone'), { href })
    expect(elsewhere).toContain('chapter two')
    expect(elsewhere).not.toContain('<a')
  })
})

describe('a link to a glossary entry in the book', () => {
  const urlOf = (
    doc: { relationTo?: string; value?: unknown },
    serverURL = 'https://example.com',
  ) => getGlossaryUrl({ config: { serverURL } } as never, doc, 'es')
  const entry = { path: 'glossary#icmp' }

  it('goes to the glossary page at its full address, in the book’s language', () => {
    expect(urlOf({ relationTo: 'glossary', value: entry })).toBe(
      'https://example.com/es/glossary#icmp',
    )
  })

  it('is drawn as its word without the app’s address or a published entry', () => {
    expect(urlOf({ relationTo: 'glossary', value: entry }, '')).toBeUndefined()
    expect(
      urlOf({
        relationTo: 'glossary',
        value: { path: null },
      }),
    ).toBeUndefined()
    expect(urlOf({ relationTo: 'glossary', value: 'an-id' })).toBeUndefined()
    expect(urlOf({ relationTo: 'pages', value: entry })).toBeUndefined()
  })
})

describe('the images a book embeds', () => {
  it('are fetched at the large size, and given up on after a while', async () => {
    const { fetchImage } = await import('../src/jobs/generate-epub')
    const calls: [string, RequestInit | undefined][] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      return new Response(new Uint8Array([1, 2, 3]))
    }) as typeof fetch
    try {
      const bytes = await fetchImage(
        { config: { serverURL: 'https://example.com' } } as never,
        {
          id: 1,
          url: '/media/photo.jpg',
          variants: { large: { url: '/media/photo-1400.jpg' } },
        },
      )
      expect(bytes).toHaveLength(3)
    } finally {
      globalThis.fetch = original
    }
    expect(calls[0]![0]).toBe('https://example.com/media/photo-1400.jpg')
    expect(calls[0]![1]?.signal).toBeInstanceOf(AbortSignal)
    // The job's module is first loaded here, which a busy machine does slowly.
  }, 30_000)
})
