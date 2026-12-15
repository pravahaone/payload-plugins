import { describe, expect, it } from 'vitest'

import { getServerPaymentMessages } from '../src/messages'

describe("the module's words for a site whose language names its region", () => {
  it('are its Spanish for es-MX, not its English', () => {
    expect(getServerPaymentMessages('es-MX')).toEqual(
      getServerPaymentMessages('es'),
    )
    expect(getServerPaymentMessages('es-MX')).not.toEqual(
      getServerPaymentMessages('en'),
    )
  })
})
