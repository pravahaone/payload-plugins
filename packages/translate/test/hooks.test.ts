import { describe, expect, it, vi } from 'vitest'

import { queueAutoTranslate, queueAutoTranslateGlobal } from '../src/hooks'

/** A default-locale save, its job queue a spy. */
const save = (context: Record<string, unknown>) => {
  const queue = vi.fn()
  const req = {
    context,
    locale: 'en',
    payload: {
      config: { localization: { defaultLocale: 'en' } },
      jobs: { queue },
      logger: { info: () => undefined },
    },
  } as never
  return { queue, req }
}

describe('a save that asks for no side effects', () => {
  it('queues no translation, under the shared key or the plugin’s own', async () => {
    for (const context of [
      { disableSideEffects: true },
      { disableAutoTranslate: true },
    ]) {
      const { queue, req } = save(context)
      await queueAutoTranslate({ collection: 'posts' })({
        doc: { id: 1 },
        req,
      } as never)
      await queueAutoTranslateGlobal({ global: 'header' })({ req } as never)
      expect(queue, JSON.stringify(context)).not.toHaveBeenCalled()
    }
  })

  it('queues one where it asks nothing', async () => {
    const { queue, req } = save({})
    await queueAutoTranslate({ collection: 'posts' })({
      doc: { id: 1 },
      req,
    } as never)
    expect(queue).toHaveBeenCalledTimes(1)
  })
})

describe('a save on a site in one language', () => {
  it('queues no translation: there is nothing to translate into', async () => {
    const queue = vi.fn()
    const req = {
      context: {},
      payload: {
        config: {},
        jobs: { queue },
        logger: { info: () => undefined },
      },
    } as never
    await queueAutoTranslate({ collection: 'posts' })({
      doc: { id: 1 },
      req,
    } as never)
    await queueAutoTranslateGlobal({ global: 'header' })({ req } as never)
    expect(queue).not.toHaveBeenCalled()
  })
})
