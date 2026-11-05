import { describe, expect, it } from 'vitest'

import type { PayloadRequest } from 'payload'

import { allocateForReport } from '../src/reports/reports'

describe("settling a report's payment", () => {
  it("leaves the caller's context as it was, though a nested write gave the request a new one", async () => {
    const outer = { kept: true }
    const req = { context: outer } as unknown as PayloadRequest
    let seen: Record<string, unknown> | undefined
    await allocateForReport(req, async (inner) => {
      seen = { ...inner.context }
      // As a nested Payload operation does: the request's context replaced by a copy.
      inner.context = { ...inner.context }
    })
    expect(Object.values(seen ?? {})).toContain(true)
    expect(outer).toEqual({ kept: true })
    expect(req.context).toEqual({ kept: true })
  })
})
