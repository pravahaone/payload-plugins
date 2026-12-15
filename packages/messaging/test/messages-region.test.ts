import { describe, expect, it } from 'vitest'

import { getEmailMessages, mergeAppMessages } from '../src/email/messages'

describe("a mail's words for a site whose language names its region", () => {
  it("are the shell's Spanish for es-MX, not its English", () => {
    expect(getEmailMessages('es-MX')).toEqual(getEmailMessages('es'))
    expect(getEmailMessages('es-MX')).not.toEqual(getEmailMessages('en'))
  })

  it("are a plugin's Spanish for es-MX", () => {
    const shipped = { en: { hello: 'Hello' }, es: { hello: 'Hola' } }
    expect(mergeAppMessages(shipped, 'es-MX', undefined)).toEqual({
      hello: 'Hola',
    })
  })
})
