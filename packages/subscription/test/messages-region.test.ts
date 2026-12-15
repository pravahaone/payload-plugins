import { describe, expect, it } from 'vitest'

import { getSubscriptionMessages as messagesIn } from '../src/messages'

describe("the module's words for a site whose language names its region", () => {
  it('are its Spanish for es-MX, not its English', async () => {
    expect(await messagesIn('es-MX')).toEqual(await messagesIn('es'))
    expect(await messagesIn('es-MX')).not.toEqual(await messagesIn('en'))
  })
})
