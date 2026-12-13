import { describe, expect, it } from 'vitest'

import { emailMessages, withAppMessages } from '../src/email/messages'

describe("a mail's words for a site whose language names its region", () => {
  it("are the shell's Spanish for es-MX, not its English", () => {
    expect(emailMessages('es-MX')).toEqual(emailMessages('es'))
    expect(emailMessages('es-MX')).not.toEqual(emailMessages('en'))
  })

  it("are a plugin's Spanish for es-MX", () => {
    const shipped = { en: { hello: 'Hello' }, es: { hello: 'Hola' } }
    expect(withAppMessages(shipped, 'es-MX', undefined)).toEqual({
      hello: 'Hola',
    })
  })
})
