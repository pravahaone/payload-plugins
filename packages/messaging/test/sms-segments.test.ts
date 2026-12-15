import { describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { sendSms } from '../src/delivery/sms'
import { countSmsSegments } from '../src/sms/segments'

describe('countSmsSegments', () => {
  it('counts a GSM-7 message in septets: 160 to one segment, 153 once split', () => {
    expect(countSmsSegments('a'.repeat(160))).toEqual({
      encoding: 'gsm7',
      length: 160,
      segments: 1,
    })
    expect(countSmsSegments('a'.repeat(161)).segments).toBe(2)
    expect(countSmsSegments('a'.repeat(306)).segments).toBe(2)
    expect(countSmsSegments('a'.repeat(307)).segments).toBe(3)
  })

  it('counts an extension character as two', () => {
    expect(countSmsSegments('€'.repeat(80))).toMatchObject({
      encoding: 'gsm7',
      length: 160,
      segments: 1,
    })
    expect(countSmsSegments('€'.repeat(81)).segments).toBe(2)
  })

  it('sends the whole message as UCS-2 for one character outside the alphabet', () => {
    expect(countSmsSegments(`${'a'.repeat(69)}ó`)).toEqual({
      encoding: 'ucs2',
      length: 70,
      segments: 1,
    })
    expect(countSmsSegments(`${'a'.repeat(70)}’`).segments).toBe(2)
    expect(countSmsSegments('क'.repeat(134)).segments).toBe(2)
    expect(countSmsSegments('क'.repeat(135)).segments).toBe(3)
  })

  it('keeps the accents GSM-7 has', () => {
    expect(
      countSmsSegments('Votre code de vérification est 123456.').encoding,
    ).toBe('gsm7')
  })
})

describe('sendSms', () => {
  it('warns once for a wording that is billed as more than one segment, whatever its code', async () => {
    const warn = vi.fn()
    const sendSMS = vi.fn()
    const payload = { logger: { warn }, sendSMS } as unknown as BasePayload
    const to = '+15550100'
    const spanish = (code: string) =>
      `Tu código de acceso para Example Organization es ${code}. Caduca en 5 minutos.`
    await sendSms(payload, { body: spanish('123456'), to })
    await sendSms(payload, { body: spanish('654321'), to })
    expect(sendSMS).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toMatchObject({ segments: 2 })
    await sendSms(payload, { body: 'Your code is 123456.', to })
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
