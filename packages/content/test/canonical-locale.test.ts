import { describe, expect, it, vi } from 'vitest'

import { getCanonicalLocale } from '../src/server/canonical-locale'

/**
 * An app in three locales, its default `en`. `own` is what a read of the
 * locale with no fallback finds of `localeUpdatedAt`.
 */
const app = (own?: string) => {
  const findByID = vi.fn(async () => ({ id: 1, localeUpdatedAt: own }))
  const payload = {
    config: {
      localization: { defaultLocale: 'en', localeCodes: ['en', 'es', 'fr'] },
    },
    findByID,
  } as never
  return { findByID, payload }
}

const written = '2026-01-01T00:00:00.000Z'

describe('the locale whose page is canonical', () => {
  it('is the page’s own for a document the translate plugin does not track', async () => {
    const { payload } = app()
    expect(
      await getCanonicalLocale({ doc: { id: 1 }, locale: 'fr', payload }),
    ).toBe('fr')
  })

  it('is the default locale for a locale never written, on a document with no source named', async () => {
    const { findByID, payload } = app()
    const doc = { id: 1, sourceUpdatedAt: written }
    expect(await getCanonicalLocale({ doc, locale: 'es', payload })).toBe('en')
    expect(await getCanonicalLocale({ doc, locale: 'en', payload })).toBe('en')
    expect(findByID).not.toHaveBeenCalled()
  })

  it('is the page’s own for a locale that is written, with no second read where the source is the default', async () => {
    const { findByID, payload } = app()
    const doc = { id: 1, localeUpdatedAt: written, sourceUpdatedAt: written }
    expect(await getCanonicalLocale({ doc, locale: 'es', payload })).toBe('es')
    expect(findByID).not.toHaveBeenCalled()
  })

  it('is the source locale where neither the locale nor the default one is written', async () => {
    const { payload } = app()
    const doc = { id: 1, sourceLocale: 'es', sourceUpdatedAt: written }
    expect(await getCanonicalLocale({ doc, locale: 'es', payload })).toBe('es')
    expect(await getCanonicalLocale({ doc, locale: 'en', payload })).toBe('es')
    expect(await getCanonicalLocale({ doc, locale: 'fr', payload })).toBe('es')
  })

  it('is the default locale for a third locale that only fell back to the default one’s date', async () => {
    const { findByID, payload } = app(undefined)
    const doc = {
      id: 1,
      localeUpdatedAt: written,
      sourceLocale: 'es',
      sourceUpdatedAt: written,
    }
    expect(
      await getCanonicalLocale({
        collection: 'pages',
        doc,
        locale: 'fr',
        payload,
      }),
    ).toBe('en')
    expect(findByID).toHaveBeenCalledWith(
      expect.objectContaining({ fallbackLocale: false, locale: 'fr' }),
    )
  })

  it('is the third locale’s own page once that locale is written', async () => {
    const { payload } = app(written)
    const doc = {
      id: 1,
      localeUpdatedAt: written,
      sourceLocale: 'es',
      sourceUpdatedAt: written,
    }
    expect(
      await getCanonicalLocale({
        collection: 'pages',
        doc,
        locale: 'fr',
        payload,
      }),
    ).toBe('fr')
  })

  it('reads a source locale the app no longer has as the default one', async () => {
    const { payload } = app()
    const doc = { id: 1, sourceLocale: 'de', sourceUpdatedAt: written }
    expect(await getCanonicalLocale({ doc, locale: 'es', payload })).toBe('en')
  })
})
