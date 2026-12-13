import { describe, expect, it } from 'vitest'

import { paymentMessagesIn } from '../src/messages'

describe("the module's words for a site whose language names its region", () => {
  it('are its Spanish for es-MX, not its English', () => {
    expect(paymentMessagesIn('es-MX')).toEqual(paymentMessagesIn('es'))
    expect(paymentMessagesIn('es-MX')).not.toEqual(paymentMessagesIn('en'))
  })
})
