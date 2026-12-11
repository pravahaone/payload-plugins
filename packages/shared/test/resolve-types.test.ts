import { describe, expectTypeOf, it } from 'vitest'

import type { ResolveDocument, ResolveGlobal } from '../src/payload'

type Fallback = { id: string; title?: null | string }

describe("a plugin's document types", () => {
  it('fall back to the plugin’s own where the site generated none', () => {
    expectTypeOf<
      ResolveDocument<'no-such-collection', Fallback>
    >().toEqualTypeOf<Fallback>()
    expectTypeOf<
      ResolveGlobal<'no-such-global', Fallback>
    >().toEqualTypeOf<Fallback>()
  })
})
