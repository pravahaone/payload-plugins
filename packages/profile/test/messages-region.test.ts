import { describe, expect, it } from 'vitest'

import { getProfileMessages } from '../src/messages'

describe("the module's words for a site whose language names its region", () => {
  it('are its Spanish for es-MX, not its English', async () => {
    expect(await getProfileMessages('es-MX')).toEqual(
      await getProfileMessages('es'),
    )
    expect(await getProfileMessages('es-MX')).not.toEqual(
      await getProfileMessages('en'),
    )
  })

  it('are its whole English for en-GB', async () => {
    expect(await getProfileMessages('en-GB')).toEqual(
      await getProfileMessages('en'),
    )
  })
})
