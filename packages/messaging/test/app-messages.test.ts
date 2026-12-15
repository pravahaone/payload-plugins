import { describe, expect, it } from 'vitest'

import { getEmailMessages } from '../src/email'
import { resolveMessagingOptions } from '../src/options'

describe("an app's own strings for mail", () => {
  it('reword one string and leave the rest the plugin’s', () => {
    const app = {
      email: { es: { messaging: { footer: { ignore: 'Puede ignorarlo.' } } } },
    }
    const strings = getEmailMessages('es', app)
    expect(strings.footer.ignore).toBe('Puede ignorarlo.')
    expect(strings.footer.notice).toBe(getEmailMessages('es').footer.notice)
  })

  it('add a language the plugin does not ship, English where a key is missing', () => {
    const app = {
      email: {
        de: { messaging: { footer: { ignore: 'Sie können sie ignorieren.' } } },
      },
    }
    const strings = getEmailMessages('de', app)
    expect(strings.footer.ignore).toBe('Sie können sie ignorieren.')
    expect(strings.footer.notice).toBe(getEmailMessages('en').footer.notice)
    expect(getEmailMessages('de')).toEqual(getEmailMessages('en'))
  })

  it('reach a message through the resolved options', () => {
    expect(resolveMessagingOptions().messages).toEqual({})
    const messages = { sms: { de: { profile: {} } } }
    expect(resolveMessagingOptions({ messages }).messages).toBe(messages)
  })
})
