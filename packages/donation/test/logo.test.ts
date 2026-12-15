import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createLogoEndpoint } from '../src/endpoints/logo'
import { renderBrandLogo } from '../src/server/render-logo'

vi.mock('../src/server/render-logo', () => ({ renderBrandLogo: vi.fn() }))

const ask = (endpoint: ReturnType<typeof createLogoEndpoint>) =>
  endpoint.handler({} as never) as Promise<Response>

describe('the letter’s logo', () => {
  beforeEach(() => {
    vi.mocked(renderBrandLogo).mockReset()
  })

  it('is drawn once per process, and may be kept by a shared cache', async () => {
    vi.mocked(renderBrandLogo).mockResolvedValue({
      height: 240,
      png: Buffer.from('png'),
      width: 480,
    })
    const endpoint = createLogoEndpoint('/logo.svg')
    const [first, second] = [await ask(endpoint), await ask(endpoint)]
    expect(renderBrandLogo).toHaveBeenCalledOnce()
    expect(await second.json()).toEqual(await first.json())
    expect(first.headers.get('Cache-Control')).toContain('s-maxage=3600')
  })

  it('is drawn again after a drawing that failed', async () => {
    vi.mocked(renderBrandLogo)
      .mockRejectedValueOnce(new Error('no file'))
      .mockResolvedValue({ height: 1, png: Buffer.from('png'), width: 1 })
    const endpoint = createLogoEndpoint('/logo.svg')
    await expect(ask(endpoint)).rejects.toThrow('no file')
    expect((await ask(endpoint)).status).toBe(200)
  })
})
