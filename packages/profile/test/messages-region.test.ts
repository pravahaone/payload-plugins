import { describe, expect, it } from 'vitest'

import { profileMessages } from '../src/messages'

describe("the module's words for a site whose language names its region", () => {
  it('are its Spanish for es-MX, not its English', async () => {
    expect(await profileMessages('es-MX')).toEqual(await profileMessages('es'))
    expect(await profileMessages('es-MX')).not.toEqual(
      await profileMessages('en'),
    )
  })

  it('are its whole English for en-GB', async () => {
    expect(await profileMessages('en-GB')).toEqual(await profileMessages('en'))
  })
})
