import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type DatabaseKVAdapter,
  type Payload,
} from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { createToken, hashToken } from '@pravahaone/shared/payload'

import config from '../../dev/payload.config'
import { getRelatedPeople } from '../../src/account'
import { deleteExpired } from '../../src/account/delete-expired'
import { eraseAccount } from '../../src/account/erase-account'
import { startMerge } from '../../src/account/merge-flow'
import { mergeUsers } from '../../src/account/merge-users'
import type { User } from '../../src/types'
import { getAnswer } from '../answer'

/**
 * The member's side of `users.relationships`: what a member reads of it,
 * ending one, and the journal both people get.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'profile-related-'))
  getMessagingOptions(payload).mail.sink = sink
})

/** The mail sent since the last call, the `mail` queue delivered first. */
const mail = async () => {
  await payload.jobs.run({ limit: 1000, overrideAccess: true, queue: 'mail' })
  if (!existsSync(sink)) return []
  const sent = readdirSync(sink).map(
    (file) =>
      JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
        subject: string
        text: string
        to: string
      },
  )
  rmSync(sink, { force: true, recursive: true })
  return sent
}

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** An account, verified, by name. */
const account = async (name: string) =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${name.toLowerCase()}-${stamp()}@example.test`,
      emailVerified: true,
      name,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

/** An endpoint of `users` called as `user`, or as a visitor. */
const call = async (
  path: string,
  user: null | User,
  data?: Record<string, unknown>,
) => {
  const endpoint = (payload.collections.users!.config.endpoints || []).find(
    (candidate) => candidate.path === path,
  )!
  const req = await createPayloadRequest({ payload })
  Object.assign(req, {
    data: data ?? {},
    user: user ? { ...user, collection: 'users' } : null,
  })
  return await getAnswer(endpoint.handler(req))
}

/**
 * "Which address did I use?" over HTTP, each time from another address so
 * the rate limit never answers instead.
 */
const whichAddress = async (body: { email: string }) => {
  const { getAuth } = await import('../../src/auth')
  return getAuth(payload).handler(
    new Request('http://localhost:3000/api/auth/which-address', {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 250) + 1}`,
      },
      method: 'POST',
    }),
  )
}

const getRelationships = async (id: number | string) =>
  (
    (await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })) as User
  ).relationships ?? []

const getJournal = async (id: number | string) =>
  (
    await payload.find({
      collection: 'user-journal',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: id } },
          { event: { equals: 'relationship-changed' } },
        ],
      },
    })
  ).docs.map((entry) => (entry as { detail?: string }).detail)

describe('a member’s related people', () => {
  it('lists the member’s types with names, never the staff note or staff’s own types', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const colleague = await account('Colleague')
    await payload.update({
      collection: 'users',
      data: {
        relationships: [
          {
            note: 'Met at the spring fair',
            relatedUser: ravi.id,
            type: 'spouse',
          },
          { relatedUser: colleague.id, type: 'colleague' },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })

    const answer = await call('/related-people', ana)
    expect(answer.status).toBe(200)
    const { people } = (await answer.json()) as { people: unknown[] }
    expect(people).toEqual([{ id: ravi.id, name: 'Ravi', type: 'spouse' }])
    expect(JSON.stringify(people)).not.toContain('spring fair')

    // The mirror on Ravi reads the same way from his side.
    const req = await createPayloadRequest({ payload })
    req.user = { ...ravi, collection: 'users' } as never
    expect(await getRelatedPeople(req)).toEqual([
      { id: ana.id, name: 'Ana', type: 'spouse' },
    ])
    expect((await call('/related-people', null)).status).toBe(401)
  })

  it('ends a relationship on both people and journals it on both', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    await payload.update({
      collection: 'users',
      data: {
        relationships: [{ relatedUser: ravi.id, type: 'parent' }],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    expect(await getRelationships(ravi.id)).toEqual([
      expect.objectContaining({ relatedUser: ana.id, type: 'children' }),
    ])
    expect(await getJournal(ana.id)).toEqual([
      `Relationship added: parent ${ravi.id}.`,
    ])
    expect(await getJournal(ravi.id)).toEqual([
      `Relationship added: children ${ana.id}.`,
    ])

    // Ravi ends it from his side.
    const ended = await call('/end-relationship', ravi, {
      relatedUser: ana.id,
      type: 'children',
    })
    expect(ended.status).toBe(200)
    expect(await getRelationships(ana.id)).toEqual([])
    expect(await getRelationships(ravi.id)).toEqual([])
    expect(await getJournal(ana.id)).toContain(
      `Relationship removed: parent ${ravi.id}.`,
    )
    expect(await getJournal(ravi.id)).toContain(
      `Relationship removed: children ${ana.id}.`,
    )
  })

  it('does not end a staff-only relationship for a member', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    await payload.update({
      collection: 'users',
      data: {
        relationships: [{ relatedUser: ravi.id, type: 'handles-affairs' }],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const refused = await call('/end-relationship', ana, {
      relatedUser: ravi.id,
      type: 'handles-affairs',
    })
    expect(refused.status).toBe(400)
    expect(await getRelationships(ana.id)).toHaveLength(1)
  })
})

/** The token of an invitation's link. */
const getToken = (url: string) => new URL(url).searchParams.get('token')!

const invite = async (
  inviter: User,
  type: string,
  email?: string,
): Promise<string> => {
  const answer = await call('/relationship-invitations', inviter, {
    email,
    type,
  })
  expect(answer.status).toBe(200)
  return getToken(((await answer.json()) as { url: string }).url)
}

const getWaiting = async (id: number | string) =>
  ((
    await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
      showHiddenFields: true,
    })
  ).relationshipInvitations ?? []) as {
    email?: string
    expiresAt: string
    tokenHash?: string
  }[]

describe('an invitation to record a relationship', () => {
  it('is accepted from a forwarded link by another address’s account, on both people, and the inviter is told', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    await mail()
    const sentTo = `ravi-other-${stamp()}@example.test`
    const token = await invite(ana, 'spouse', sentTo)

    // The address has no account: the mail invites a sign-up.
    const [invitation, ...others] = await mail()
    expect(others).toEqual([])
    expect(invitation!.to).toBe(sentTo)
    expect(invitation!.text).toContain('or create one')
    expect(invitation!.text).not.toContain('Ana')
    const [row] = await getWaiting(ana.id)
    expect(row).toMatchObject({ email: sentTo, type: 'spouse' })
    expect(row!.tokenHash).not.toBe(token)

    // The page, signed out, names the inviter and the relationship only.
    const preview = await call('/preview-relationship-invitation', null, {
      token,
    })
    expect(await preview.json()).toEqual({
      inviter: 'Ana',
      newAccount: false,
      own: false,
      type: 'spouse',
    })

    // Ravi opens the forwarded link signed in under his own address.
    const accepted = await call('/answer-relationship-invitation', ravi, {
      accept: true,
      token,
    })
    expect(accepted.status).toBe(200)
    expect(await accepted.json()).toMatchObject({ addEmail: sentTo })
    expect(await getRelationships(ana.id)).toEqual([
      expect.objectContaining({ relatedUser: ravi.id, type: 'spouse' }),
    ])
    expect(await getRelationships(ravi.id)).toEqual([
      expect.objectContaining({ relatedUser: ana.id, type: 'spouse' }),
    ])
    expect(await getJournal(ana.id)).toEqual([
      `Relationship added: spouse ${ravi.id}.`,
    ])
    expect(await getJournal(ravi.id)).toEqual([
      `Relationship added: spouse ${ana.id}.`,
    ])
    expect(await getWaiting(ana.id)).toEqual([])
    const told = await mail()
    expect(told.map((each) => each.to)).toEqual([ana.email])
    expect(told[0]!.text).toContain('Ravi (r•••@example.test)')
    expect(told[0]!.text).toContain(
      'People related to you can register you for events.',
    )

    // Used once.
    const again = await call('/answer-relationship-invitation', ravi, {
      accept: true,
      token,
    })
    expect(again.status).toBe(400)
  })

  it('asks an address that has an account to sign in, and the inviter’s answer is the same', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    await mail()
    const withAccount = await call('/relationship-invitations', ana, {
      email: ravi.email,
      type: 'sibling',
    })
    const withoutAccount = await call('/relationship-invitations', ana, {
      email: `nobody-${stamp()}@example.test`,
      type: 'sibling',
    })
    const keys = async (answer: Response) =>
      Object.keys((await answer.json()) as object).sort()
    expect(withAccount.status).toBe(withoutAccount.status)
    expect(await keys(withAccount)).toEqual(await keys(withoutAccount))
    const sent = await mail()
    const toRavi = sent.find((each) => each.to === ravi.email)!
    expect(toRavi.text).toContain('You already have an account')
    expect(toRavi.text).toContain('Sign in to accept')
    const toNobody = sent.find((each) => each.to !== ravi.email)!
    expect(toNobody.text).not.toContain('You already have an account')
  })

  it('tells the inviter whether it was mailed, so a refused mail is not shown as sent', async () => {
    const ana = await account('Ana')
    const to = `invited-${stamp()}@real.tld`
    const site = payload as unknown as { sendEmail: Payload['sendEmail'] }
    const send = site.sendEmail
    site.sendEmail = async () => {
      throw new Error('The mail provider is down.')
    }
    try {
      const refused = await call('/relationship-invitations', ana, {
        email: to,
        type: 'sibling',
      })
      expect(refused.status).toBe(200)
      expect(await refused.json()).toMatchObject({ mailed: false })
    } finally {
      site.sendEmail = send
    }
    site.sendEmail = async () => ({})
    try {
      const mailed = await call('/relationship-invitations', ana, {
        email: to,
        type: 'sibling',
      })
      expect(await mailed.json()).toMatchObject({ mailed: true })
    } finally {
      site.sendEmail = send
    }
    await mail()
  })

  it('refuses an expired link, the inviter’s own account, and a visitor', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const token = await invite(ana, 'parent')
    expect(
      (
        await call('/answer-relationship-invitation', ana, {
          accept: true,
          token,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call('/answer-relationship-invitation', null, {
          accept: true,
          token,
        })
      ).status,
    ).toBe(401)
    const own = await call('/preview-relationship-invitation', ana, { token })
    expect(await own.json()).toMatchObject({ own: true })

    const rows = await getWaiting(ana.id)
    await payload.update({
      collection: 'users',
      data: {
        relationshipInvitations: rows.map((row) => ({
          ...row,
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        })),
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    expect(
      (
        await call('/answer-relationship-invitation', ravi, {
          accept: true,
          token,
        })
      ).status,
    ).toBe(400)
    // The purge takes the expired invitation, and its address with it.
    await deleteExpired(payload)
    expect(await getWaiting(ana.id)).toEqual([])
  })

  it('stops an account made after the invitation, and lets an older one through', async () => {
    const ana = await account('Ana')
    const older = await account('Older')
    await new Promise((resolve) => setTimeout(resolve, 10))
    const token = await invite(ana, 'children')
    const newer = await account('Newer')
    const standing = async (reader: User) =>
      (
        (await (
          await call('/preview-relationship-invitation', reader, { token })
        ).json()) as { newAccount: boolean }
      ).newAccount
    expect(await standing(newer)).toBe(true)
    expect(await standing(older)).toBe(false)
  })

  it('is declined without a relationship, and withdrawn by the inviter', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const declined = await invite(ana, 'relatedTo')
    expect(
      (
        await call('/answer-relationship-invitation', ravi, {
          accept: false,
          token: declined,
        })
      ).status,
    ).toBe(200)
    expect(await getRelationships(ana.id)).toEqual([])
    expect(await getWaiting(ana.id)).toEqual([])

    await invite(ana, 'relatedTo')
    const { relationshipInvitations } = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: ana.id,
      overrideAccess: true,
    })) as { relationshipInvitations: { id: string }[] }
    await call('/cancel-relationship-invitation', ana, {
      id: relationshipInvitations[0]!.id,
    })
    expect(await getWaiting(ana.id)).toEqual([])
  })

  it('is limited in how many wait and how many go out in a day', async () => {
    const ana = await account('Ana')
    for (let sent = 0; sent < 10; sent += 1) await invite(ana, 'sibling')
    const full = await call('/relationship-invitations', ana, {
      type: 'sibling',
    })
    expect(full.status).toBe(400)
    await payload.kv.set(`profile:invitations:${ana.id}`, {
      count: 10,
      since: Date.now(),
    })
    await payload.update({
      collection: 'users',
      data: { relationshipInvitations: [] } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const today = await call('/relationship-invitations', ana, {
      type: 'sibling',
    })
    expect(today.status).toBe(429)
  })

  it('is listed in the inviter’s export without its token, and removed at erasure', async () => {
    const ana = await account('Ana')
    const sentTo = `export-${stamp()}@example.test`
    await invite(ana, 'spouse', sentTo)
    const exported = await call('/export-data', ana)
    const file = JSON.stringify(await exported.json())
    expect(file).toContain(sentTo)
    expect(file).not.toContain('tokenHash')

    const req = await createPayloadRequest({ payload })
    await eraseAccount({ id: ana.id, payload, req })
    const erased = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: ana.id,
      overrideAccess: true,
      showHiddenFields: true,
      trash: true,
    })) as { relationshipInvitations?: unknown[] }
    expect(erased.relationshipInvitations ?? []).toEqual([])
  })
})

describe('a relationship staff record', () => {
  it('mails both people once it commits, a staff-only type nobody', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const colleague = await account('Colleague')
    await mail()
    await payload.update({
      collection: 'users',
      data: {
        relationships: [
          { relatedUser: ravi.id, type: 'parent' },
          { relatedUser: colleague.id, type: 'colleague' },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const sent = await mail()
    expect(sent.map((each) => each.to).sort()).toEqual(
      [ana.email, ravi.email].sort(),
    )
    const toAna = sent.find((each) => each.to === ana.email)!
    expect(toAna.subject).toBe('A relationship was recorded on your account')
    expect(toAna.text).toContain('recorded Ravi as your parent')
    expect(toAna.text).toContain(
      'People related to you can register you for events.',
    )
    expect(sent.find((each) => each.to === ravi.email)!.text).toContain(
      'recorded Ana as your child',
    )
  })
})

describe('"Which address did I use?"', () => {
  it('answers the same for every address, and mails only one with an account', async () => {
    const ana = await account('Ana')
    await mail()
    const known = await whichAddress({ email: ana.email })
    const unknown = await whichAddress({
      email: `nobody-${stamp()}@example.test`,
    })
    expect(known.status).toBe(200)
    expect(unknown.status).toBe(200)
    expect(await known.json()).toEqual(await unknown.json())
    const sent = await mail()
    expect(sent.map((each) => each.to)).toEqual([ana.email])
    expect(sent[0]!.subject).toBe('You have an account here')

    // Once a day to an address.
    await whichAddress({ email: ana.email })
    expect(await mail()).toEqual([])
  })

  it('keeps no address in the key-value store, and erasure leaves nothing of either mail limit', async () => {
    const ana = await account('Ana')
    const added = `ana-added-${stamp()}@example.test`
    await payload.update({
      collection: 'users',
      data: {
        emails: [
          { address: ana.email, isPrimary: true },
          { address: added, isPrimary: false },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const before = new Set(await payload.kv.keys())
    await whichAddress({ email: ana.email })
    await whichAddress({ email: added })
    const written = (await payload.kv.keys()).filter((key) => !before.has(key))
    expect(written).toHaveLength(2)
    for (const key of written) {
      expect(key).not.toContain(ana.email)
      expect(key).not.toContain(added)
    }

    const req = await createPayloadRequest({ payload })
    await eraseAccount({ id: ana.id, payload, req })
    const left = new Set(await payload.kv.keys())
    expect(written.filter((key) => left.has(key))).toEqual([])
  })

  it('leaves nothing of either mail limit at erasure for an address the account gave up', async () => {
    const ana = await account('Ana')
    const added = `ana-added-${stamp()}@example.test`
    await payload.update({
      collection: 'users',
      data: {
        emails: [
          { address: ana.email, isPrimary: true },
          { address: added, isPrimary: false },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const before = new Set(await payload.kv.keys())
    await whichAddress({ email: added })
    const written = (await payload.kv.keys()).filter((key) => !before.has(key))
    expect(written).toHaveLength(1)

    await payload.update({
      collection: 'users',
      data: { emails: [{ address: ana.email, isPrimary: true }] } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    await eraseAccount({ id: ana.id, payload, req })
    const left = new Set(await payload.kv.keys())
    expect(written.filter((key) => left.has(key))).toEqual([])
  })
})

/** A member signed in just now, as a step-up asks, with the request's cookie. */
const signedIn = async (name: string) => {
  const { getAuth } = await import('../../src/auth')
  const auth = getAuth(payload)
  const email = `${name.toLowerCase()}-${stamp()}@example.test`
  const password = 'int-test-password-1'
  await auth.api.signUpEmail({ body: { email, name, password } })
  const person = (
    await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
  ).docs[0] as User
  await payload.update({
    collection: 'users',
    data: { emailVerified: true } as never,
    id: person.id,
    overrideAccess: true,
  })
  const session = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  })
  const cookie = session.headers
    .getSetCookie()
    .map((each) => each.split(';')[0])
    .join('; ')
  return { cookie, person }
}

/** An endpoint of `users` called as a signed-in member, with their session's cookie. */
const asMember = async (
  path: string,
  { cookie, person }: { cookie: string; person: User },
  data: Record<string, unknown>,
) => {
  const endpoint = (payload.collections.users!.config.endpoints || []).find(
    (candidate) => candidate.path === path,
  )!
  const req = await createPayloadRequest({ payload })
  Object.assign(req, {
    data,
    headers: new Headers({ cookie }),
    user: { ...person, collection: 'users' },
  })
  return await getAnswer(endpoint.handler(req))
}

/**
 * Holds the work a route leaves for after its answer, as a site that sends
 * mail after the response does, until `drain` runs it.
 */
const holdAnswers = () => {
  const tasks: (() => Promise<void>)[] = []
  const options = getMessagingOptions(payload).mail as {
    afterResponse?: (task: () => Promise<void>) => void
  }
  options.afterResponse = (task) => void tasks.push(task)
  return {
    drain: async () => {
      while (tasks.length) await tasks.shift()!()
    },
    release: () => {
      delete options.afterResponse
    },
    tasks,
  }
}

describe('the doors that answer the same for every address', () => {
  it('mail only after the answer, where the site sends mail after the response', async () => {
    const ana = await account('Ana')
    await mail()
    const tasks: (() => Promise<void>)[] = []
    const options = getMessagingOptions(payload).mail as {
      afterResponse?: (task: () => Promise<void>) => void
    }
    options.afterResponse = (task) => void tasks.push(task)
    try {
      await whichAddress({ email: ana.email })
      const { getAuth } = await import('../../src/auth')
      const reset = await getAuth(payload).handler(
        new Request('http://localhost:3000/api/auth/request-password-reset', {
          body: JSON.stringify({ email: ana.email, redirectTo: '/reset' }),
          headers: {
            'content-type': 'application/json',
            origin: 'http://localhost:3000',
          },
          method: 'POST',
        }),
      )
      expect(reset.status).toBe(200)
      // Answered, and nothing is sent to the address yet.
      expect(await mail()).toEqual([])
      while (tasks.length) await tasks.shift()!()
      expect((await mail()).map((each) => each.to)).toEqual([
        ana.email,
        ana.email,
      ])
    } finally {
      delete options.afterResponse
    }
  })

  it('mail a link to add an address only after the answer, whoever holds the address', async () => {
    const asking = await signedIn('Ana')
    const holder = await account('Holder')
    const free = `ana-new-${stamp()}@example.test`
    const waitKey = `profile:add-email:${asking.person.id}`
    const pending = async () =>
      (
        await payload.find({
          collection: 'pending-email-links',
          depth: 0,
          overrideAccess: true,
          where: { owner: { equals: asking.person.id } },
        })
      ).docs.map((row) => row.address)
    await mail()
    const held = holdAnswers()
    try {
      const toFree = await asMember('/request-add-email', asking, {
        newEmail: free,
      })
      expect(toFree.status).toBe(200)
      expect(await toFree.json()).toEqual({ ok: true })
      // Answered with the wait started, and nothing written or sent yet.
      expect(await payload.kv.get(waitKey)).not.toBeNull()
      expect(await mail()).toEqual([])
      expect(await pending()).toEqual([])

      await payload.kv.delete(waitKey)
      const toHeld = await asMember('/request-add-email', asking, {
        newEmail: holder.email,
      })
      expect(toHeld.status).toBe(200)
      expect(await toHeld.json()).toEqual({ ok: true })
      expect(await payload.kv.get(waitKey)).not.toBeNull()
      // Each answer leaves the same work for after it.
      expect(held.tasks).toHaveLength(2)

      await held.drain()
      expect((await mail()).map((each) => each.to)).toEqual([free])
      expect((await pending()).sort()).toEqual([free, holder.email].sort())
    } finally {
      held.release()
    }
  })

  it('start a merge only after the answer, whether or not the address has an account', async () => {
    const asking = await signedIn('Ravi')
    const other = await account('RaviSecond')
    const waitKey = `profile:own-merge:${asking.person.id}`
    const requests = async () =>
      (
        await payload.find({
          collection: 'user-merge-requests',
          depth: 0,
          overrideAccess: true,
          where: { survivor: { equals: asking.person.id } },
        })
      ).docs
    await mail()
    const held = holdAnswers()
    try {
      const toHeld = await asMember('/request-own-merge', asking, {
        email: other.email,
      })
      expect(toHeld.status).toBe(200)
      expect(await toHeld.json()).toEqual({ ok: true })
      // Answered with the wait started, and nothing written or sent yet.
      expect(await payload.kv.get(waitKey)).not.toBeNull()
      expect(await mail()).toEqual([])
      expect(await requests()).toEqual([])

      await payload.kv.delete(waitKey)
      const toNobody = await asMember('/request-own-merge', asking, {
        email: `nobody-${stamp()}@example.test`,
      })
      expect(toNobody.status).toBe(200)
      expect(await toNobody.json()).toEqual({ ok: true })
      expect(await payload.kv.get(waitKey)).not.toBeNull()
      // Each answer leaves the same work for after it.
      expect(held.tasks).toHaveLength(2)

      // The second ask replaces the first request and mails the asker again.
      await held.drain()
      expect((await mail()).map((each) => each.to).sort()).toEqual(
        [asking.person.email, asking.person.email, other.email].sort(),
      )
      expect((await requests()).map((row) => row.status).sort()).toEqual([
        'cancelled',
        'pending',
      ])
    } finally {
      held.release()
    }
  })
})

describe('an address another account holds, asked for by a member', () => {
  type Member = { cookie: string; person: User }

  /** Returns the member's pending links, as the member reads them. */
  const getOwnLinks = async ({ person }: Member) =>
    (
      await payload.find({
        collection: 'pending-email-links',
        depth: 0,
        overrideAccess: false,
        sort: 'createdAt',
        user: { ...person, collection: 'users' },
        where: { owner: { equals: person.id } },
      })
    ).docs as unknown as Record<string, unknown>[]

  /** Returns every row holding `address`, whoever asked. */
  const getLinksTo = async (address: string) =>
    (
      await payload.find({
        collection: 'pending-email-links',
        depth: 0,
        overrideAccess: true,
        where: { address: { equals: address } },
      })
    ).docs

  /**
   * Returns what a row shows its owner, but for the address and when it was
   * written.
   */
  const getRowShape = (row: Record<string, unknown>) => ({
    fields: Object.keys(row).sort(),
    lifetime:
      Date.parse(String(row.tokenExpiresAt)) -
      Date.parse(String(row.createdAt)),
    owner: row.owner,
  })

  /** Fails unless two rows have the same shape, lifetimes to the second. */
  const assertSameShape = (
    one: Record<string, unknown>,
    other: Record<string, unknown>,
  ) => {
    const [a, b] = [getRowShape(one), getRowShape(other)]
    expect(b.fields).toEqual(a.fields)
    expect(b.owner).toEqual(a.owner)
    expect(Math.abs(b.lifetime - a.lifetime)).toBeLessThan(1000)
  }

  /** Calls an endpoint once the minute's wait is over: its status and body. */
  const callAfterWait = async (
    path: '/cancel-add-email' | '/request-add-email',
    member: Member,
    data: Record<string, unknown>,
  ) => {
    await payload.kv.delete(`profile:add-email:${member.person.id}`)
    const answer = await asMember(path, member, data)
    return { body: await answer.json(), status: answer.status }
  }

  /** Returns the token in a mailed add-address link. */
  const getLinkToken = (text: string) =>
    decodeURIComponent(/add-email\?token=([^\s&]+)/.exec(text)![1]!)

  const getAddresses = async (id: number | string) =>
    (
      (await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
      })) as User
    ).emails?.map((row) => row.address) ?? []

  /** Writes the address onto `holder` as a verified secondary one. */
  const ensureSecondaryAddress = (holder: User, address: string) =>
    payload.update({
      collection: 'users',
      data: {
        emails: [
          { address: holder.email, isPrimary: true },
          { address, isPrimary: false },
        ],
      } as never,
      id: holder.id,
      overrideAccess: true,
    })

  it('looks the same to the asker as a free address: the answer, the list, send again, cancel and the mail', async () => {
    const asker = await signedIn('Ana')
    const holder = await account('Holder')
    const free = `ana-new-${stamp()}@example.test`
    await mail()

    const asked = [
      await callAfterWait('/request-add-email', asker, { newEmail: free }),
      await callAfterWait('/request-add-email', asker, {
        newEmail: holder.email,
      }),
    ]
    expect(asked[0]).toEqual({ body: { ok: true }, status: 200 })
    expect(asked[1]).toEqual(asked[0])
    const sent = await mail()
    // Nothing is mailed to the asker; only the free address gets its link.
    expect(sent.filter((each) => each.to === asker.person.email)).toEqual([])
    expect(sent.map((each) => each.to)).toEqual([free])

    const listed = await getOwnLinks(asker)
    expect(listed.map((row) => row.address)).toEqual([free, holder.email])
    assertSameShape(listed[0]!, listed[1]!)
    expect(listed[1]).not.toHaveProperty('tokenHash')

    // Send again: the same answer, and each row keeps its id with a new expiry.
    const again = [
      await callAfterWait('/request-add-email', asker, { newEmail: free }),
      await callAfterWait('/request-add-email', asker, {
        newEmail: holder.email,
      }),
    ]
    expect(again[1]).toEqual(again[0])
    const relisted = await getOwnLinks(asker)
    expect(relisted.map((row) => row.id)).toEqual(listed.map((row) => row.id))
    for (const [index, row] of relisted.entries()) {
      expect(Date.parse(String(row.tokenExpiresAt))).toBeGreaterThanOrEqual(
        Date.parse(String(listed[index]!.tokenExpiresAt)),
      )
    }
    assertSameShape(relisted[0]!, relisted[1]!)
    expect(
      (await mail()).filter((each) => each.to === asker.person.email),
    ).toEqual([])

    // Read again later, the list is the same.
    expect(await getOwnLinks(asker)).toEqual(relisted)

    const cancelled = [
      await callAfterWait('/cancel-add-email', asker, { address: free }),
      await callAfterWait('/cancel-add-email', asker, {
        address: holder.email,
      }),
    ]
    expect(cancelled[0]).toEqual({ body: { ok: true }, status: 200 })
    expect(cancelled[1]).toEqual(cancelled[0])
    expect(await getOwnLinks(asker)).toEqual([])
  })

  it('never confirms the row of an address another account holds, with a forged token or a real one', async () => {
    const asker = await signedIn('Ravi')
    const holder = await account('Holder')
    const address = `ravi-other-${stamp()}@example.test`
    await mail()

    // Asked while the address is free, so a real link is mailed to it.
    await callAfterWait('/request-add-email', asker, { newEmail: address })
    const [link] = await mail()
    const realToken = getLinkToken(link!.text)

    // Another account takes the address, and the asker sends again.
    await ensureSecondaryAddress(holder, address)
    await callAfterWait('/request-add-email', asker, { newEmail: address })
    expect(await mail()).toEqual([])
    const before = await getOwnLinks(asker)
    expect(before.map((row) => row.address)).toEqual([address])

    for (const token of [createToken(), realToken]) {
      const confirmed = await call('/confirm-add-email', null, { token })
      expect(confirmed.status).toBe(400)
    }
    expect(await getOwnLinks(asker)).toEqual(before)

    // A token whose hash the row holds is refused too: the address is held.
    const known = createToken()
    await payload.update({
      collection: 'pending-email-links',
      data: { tokenHash: hashToken(known) },
      id: before[0]!.id as number | string,
      overrideAccess: true,
    })
    const confirmed = await call('/confirm-add-email', null, { token: known })
    expect(confirmed.status).toBe(400)

    expect(await getAddresses(asker.person.id)).not.toContain(address)
    expect(await getAddresses(holder.id)).toContain(address)
    expect(await mail()).toEqual([])
  })

  it('leaves no row behind when the asker is erased', async () => {
    const asker = await signedIn('Ana')
    const holder = await account('Holder')
    await callAfterWait('/request-add-email', asker, { newEmail: holder.email })
    expect(await getLinksTo(holder.email)).toHaveLength(1)

    const req = await createPayloadRequest({ payload })
    await eraseAccount({ id: asker.person.id, payload, req })
    expect(await getLinksTo(holder.email)).toEqual([])
  })

  it('leaves no row that confirms once the holder lets go of the address, and none past its expiry', async () => {
    const asker = await signedIn('Ravi')
    const holder = await signedIn('Holder')
    const address = `holder-second-${stamp()}@example.test`
    await ensureSecondaryAddress(holder.person, address)
    await mail()

    await callAfterWait('/request-add-email', asker, { newEmail: address })
    expect(await mail()).toEqual([])
    expect(await getLinksTo(address)).toHaveLength(1)

    const released = await asMember('/remove-email', holder, { address })
    expect(released.status).toBe(200)
    expect(await getAddresses(holder.person.id)).not.toContain(address)

    // Nothing was mailed for the row, so no token names it.
    const forged = await call('/confirm-add-email', null, {
      token: createToken(),
    })
    expect(forged.status).toBe(400)
    expect(await getAddresses(asker.person.id)).not.toContain(address)

    // Past its expiry the daily purge takes it, as any other row.
    const [row] = await getLinksTo(address)
    await payload.update({
      collection: 'pending-email-links',
      data: { tokenExpiresAt: new Date(Date.now() - 1000).toISOString() },
      id: row!.id,
      overrideAccess: true,
    })
    await deleteExpired(payload)
    expect(await getLinksTo(address)).toEqual([])

    // Asked again, now that the address is free, a link goes to it and works.
    await callAfterWait('/request-add-email', asker, { newEmail: address })
    const [link] = await mail()
    expect(link!.to).toBe(address)
    const confirmed = await call('/confirm-add-email', null, {
      token: getLinkToken(link!.text),
    })
    expect(confirmed.status).toBe(200)
    expect(await getAddresses(asker.person.id)).toContain(address)
    expect(await getLinksTo(address)).toEqual([])
  })
})

describe('a merge the member starts', () => {
  const ask = (member: { cookie: string; person: User }, email: string) =>
    asMember('/request-own-merge', member, { email })
  const confirmLink = (text: string) => {
    const url = new URL(/http:\/\/\S+merge\/confirm\S+/.exec(text)![0])
    return {
      id: url.searchParams.get('requestId')!,
      token: url.searchParams.get('token')!,
    }
  }
  const confirm = async ({ id, token }: { id: string; token: string }) => {
    const endpoint = (
      payload.collections['user-merge-requests']!.config.endpoints || []
    ).find((candidate) => candidate.path === '/:id/confirm')!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, { data: { token }, routeParams: { id }, user: null })
    return await getAnswer(endpoint.handler(req))
  }

  it('runs once both addresses confirm, the asking account staying', async () => {
    const asking = await signedIn('Ana')
    const other = await account('AnaSecond')
    await mail()
    const asked = await ask(asking, other.email)
    expect(asked.status).toBe(200)
    const sent = await mail()
    const toSurvivor = sent.find((each) => each.to === asking.person.email)!
    const toLoser = sent.find((each) => each.to === other.email)!
    expect(toSurvivor.text).toContain(
      'When the merge is successful, this will be your only active account.',
    )
    // The other account's mail never says its reader asked.
    expect(toLoser.text).toContain(
      `Someone signed in to the account ${asking.person.email} at`,
    )
    expect(toLoser.text).not.toContain('You asked')
    expect(toLoser.text).toContain(
      `When the merge is successful, ${asking.person.email} will be the only active account. This account will be merged into that one, and its records and activities, together with this email address, will be moved to that one. This account will then be removed.`,
    )

    const first = await confirm(confirmLink(toLoser.text))
    expect(await first.json()).toMatchObject({ bothConfirmed: false })
    const second = await confirm(confirmLink(toSurvivor.text))
    expect(await second.json()).toMatchObject({
      bothConfirmed: true,
      merged: true,
    })
    const gone = await payload.find({
      collection: 'users',
      overrideAccess: true,
      trash: true,
      where: { id: { equals: other.id } },
    })
    expect(gone.docs).toEqual([])
    const request = (
      await payload.find({
        collection: 'user-merge-requests',
        overrideAccess: true,
        where: { survivor: { equals: asking.person.id } },
      })
    ).docs[0] as { memberStarted?: boolean; status: string }
    expect(request).toMatchObject({ memberStarted: true, status: 'completed' })
  })

  it('lists no merge request to the member who asked, whoever holds the address', async () => {
    const asking = await signedIn('Ana')
    const other = await account('AnaSecond')
    expect((await ask(asking, other.email)).status).toBe(200)
    expect(
      (
        await payload.find({
          collection: 'user-merge-requests',
          overrideAccess: true,
          where: { survivor: { equals: asking.person.id } },
        })
      ).docs,
    ).toHaveLength(1)
    const user = { ...asking.person, collection: 'users' as const }
    await expect(
      payload.find({
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: false,
        user,
      }),
    ).rejects.toThrow()
    await expect(
      payload.count({
        collection: 'user-merge-requests',
        overrideAccess: false,
        user,
      }),
    ).rejects.toThrow()
  })

  it('answers an address with no account as one with, and refuses its own address, a second ask at once, and a visitor', async () => {
    const asking = await signedIn('Ravi')
    const nobody = await ask(asking, `nobody-${stamp()}@example.test`)
    expect(nobody.status).toBe(200)
    expect(await nobody.json()).toEqual({ ok: true })
    const [request, ...more] = (
      await payload.find({
        collection: 'user-merge-requests',
        overrideAccess: true,
        where: { survivor: { equals: asking.person.id } },
      })
    ).docs
    expect(more).toEqual([])
    expect(request!.loser ?? null).toBeNull()
    expect((await ask(asking, `another-${stamp()}@example.test`)).status).toBe(
      429,
    )
    await payload.kv.delete(`profile:own-merge:${asking.person.id}`)
    expect((await ask(asking, asking.person.email)).status).toBe(400)
    expect(
      (await call('/request-own-merge', null, { email: 'a@example.test' }))
        .status,
    ).toBe(401)
  })

  type Member = { cookie: string; person: User }

  /** Asks once the minute's wait is over: the answer's status and body. */
  const askAfterWait = async (member: Member, email: string) => {
    await payload.kv.delete(`profile:own-merge:${member.person.id}`)
    const answer = await ask(member, email)
    return { body: await answer.json(), status: answer.status }
  }

  /** Confirms a link: the answer's status and body. */
  const callConfirm = async (link: { id: string; token: string }) => {
    const answer = await confirm(link)
    return { body: await answer.json(), status: answer.status }
  }

  /**
   * Returns a mail's words, with `address`, the recipient and the link's id
   * and token masked.
   */
  const getMaskedMail = (
    sent: { subject: string; text: string; to: string },
    address: string,
  ) => ({
    subject: sent.subject,
    text: sent.text
      .replaceAll(address, '<address>')
      .replaceAll(sent.to, '<to>')
      .replace(/requestId=[^&\s]+/g, 'requestId=<id>')
      .replace(/token=[^&\s]+/g, 'token=<token>'),
  })

  /** Returns the merge link's parameter names and the values that choose words. */
  const getLinkShape = (text: string) => {
    const url = new URL(/http:\/\/\S+merge\/confirm\S+/.exec(text)![0])
    return {
      by: url.searchParams.get('by'),
      names: [...url.searchParams.keys()].sort(),
      side: url.searchParams.get('side'),
    }
  }

  /** Returns every merge request the member is the staying account of. */
  const getOwnRequests = async ({ person }: Member) =>
    (
      await payload.find({
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: true,
        where: { survivor: { equals: person.id } },
      })
    ).docs

  /**
   * Returns what the member can read of their own account: the account, the
   * data export but for when it was made, and whether merge requests can be
   * listed or counted. The account's `updatedAt` is left out: every ask
   * moves it, as `takeTurn` locks the account's row before the answer.
   */
  const getOwnView = async (member: Member) => {
    const user = { ...member.person, collection: 'users' as const }
    const exported = (await (
      await asMember('/export-data', member, {})
    ).json()) as { account: Record<string, unknown>; exportedAt?: string }
    delete exported.exportedAt
    delete exported.account.updatedAt
    const account = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.person.id,
      overrideAccess: false,
      user,
    })) as unknown as Record<string, unknown>
    delete account.updatedAt
    const merges = await Promise.allSettled([
      payload.find({
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: false,
        user,
      }),
      payload.count({
        collection: 'user-merge-requests',
        overrideAccess: false,
        user,
      }),
    ])
    return {
      account,
      exported,
      merges: merges.map((each) => each.status),
    }
  }

  it('looks the same to the asker whoever holds the address: the answer, the mail, the link and the account an hour later', async () => {
    const holder = await account('Holder')
    const secondHolder = await account('SecondHolder')
    const secondary = `second-holder-other-${stamp()}@example.test`
    await payload.update({
      collection: 'users',
      data: {
        emails: [
          { address: secondHolder.email, isPrimary: true },
          { address: secondary, isPrimary: false },
        ],
      } as never,
      id: secondHolder.id,
      overrideAccess: true,
    })
    const closed = await account('Closed')
    await payload.update({
      collection: 'users',
      data: { deletedAt: new Date().toISOString() } as never,
      id: closed.id,
      overrideAccess: true,
    })
    // An account already in a merge with a third account.
    const busy = await account('Busy')
    const third = await account('Third')
    const later = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    await payload.create({
      collection: 'user-merge-requests',
      data: {
        loser: third.id,
        loserEmailSnapshot: third.email,
        loserTokenExpiresAt: later,
        status: 'pending',
        survivor: busy.id,
        survivorEmailSnapshot: busy.email,
        survivorTokenExpiresAt: later,
      } as never,
      overrideAccess: true,
    })
    const cases = [
      { address: holder.email, name: 'held' },
      { address: `free-${stamp()}@example.test`, name: 'free' },
      { address: secondary, name: 'held as an added address' },
      { address: closed.email, name: 'held by a closed account' },
      { address: busy.email, name: 'held by an account in a merge' },
    ]
    const askers = await Promise.all(
      cases.map((_, index) => signedIn(`Asker${index}`)),
    )
    const before = await Promise.all(askers.map(getOwnView))
    await mail()

    type Answer = Awaited<ReturnType<typeof askAfterWait>>
    const answers: Answer[] = []
    for (const [index, { address }] of cases.entries()) {
      answers.push(await askAfterWait(askers[index]!, address))
    }
    const sent = await mail()
    const links: { id: string; token: string }[] = []
    const seen = cases.map(({ address }, index) => {
      const own = sent.filter((each) => each.to === askers[index]!.person.email)
      if (own[0]) links[index] = confirmLink(own[0].text)
      return {
        answer: answers[index],
        link: own.map((each) => getLinkShape(each.text)),
        mail: own.map((each) => getMaskedMail(each, address)),
      }
    })
    expect(seen).toEqual(cases.map(() => seen[0]))
    expect(seen[0]!.answer).toEqual({ body: { ok: true }, status: 200 })
    expect(seen[0]!.link).toEqual([
      {
        by: 'member',
        names: ['by', 'requestId', 'side', 'token'],
        side: 'survivor',
      },
    ])
    expect(seen[0]!.mail[0]!.text).toContain(
      'You asked to merge this account with <address>. If <address> belongs to an account that can be merged, we have sent a link there too. The accounts will be merged once you have confirmed from both.',
    )
    // The other address is mailed only where a live account holds it and
    // can start a merge.
    const askerAddresses = askers.map(({ person }) => person.email)
    expect(
      sent
        .map((each) => each.to)
        .filter((to) => !askerAddresses.includes(to))
        .sort(),
    ).toEqual([holder.email, secondHolder.email].sort())

    // Following the link, twice, and asking again: the same answers.
    const confirmed: Answer[] = []
    for (const link of links) confirmed.push(await callConfirm(link))
    expect(confirmed).toEqual(cases.map(() => confirmed[0]))
    expect(confirmed[0]).toEqual({
      body: { bothConfirmed: false, ok: true, side: 'survivor' },
      status: 200,
    })
    const again: Answer[] = []
    for (const link of links) again.push(await callConfirm(link))
    expect(again).toEqual(confirmed)

    // Asking again replaces the request: the same answers, the same new
    // mail to each asker, and the old links refused alike.
    const askedAgain: Answer[] = []
    for (const [index, { address }] of cases.entries()) {
      askedAgain.push(await askAfterWait(askers[index]!, address))
    }
    expect(askedAgain).toEqual(answers)
    const resent = await mail()
    expect(
      cases.map(({ address }, index) =>
        resent
          .filter((each) => each.to === askers[index]!.person.email)
          .map((each) => getMaskedMail(each, address)),
      ),
    ).toEqual(seen.map((each) => each.mail))
    const oldLinks: Answer[] = []
    for (const link of links) oldLinks.push(await callConfirm(link))
    expect(oldLinks).toEqual(cases.map(() => oldLinks[0]))
    expect(oldLinks[0]!.status).toBe(400)

    // An hour later, each asker reads their account as before they asked.
    vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000, toFake: ['Date'] })
    try {
      const after = await Promise.all(askers.map(getOwnView))
      expect(after).toEqual(before)
      expect(after[0]!.merges).toEqual(['rejected', 'rejected'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('merges nothing from a request for an address with no account, confirmed by the asker, and leaves no row once it ends', async () => {
    const asker = await signedIn('Ana')
    const address = `ana-other-${stamp()}@example.test`
    await mail()
    await askAfterWait(asker, address)
    const [own] = (await mail()).filter(
      (each) => each.to === asker.person.email,
    )
    expect(own).toBeDefined()
    const link = confirmLink(own!.text)
    const waiting = {
      body: { bothConfirmed: false, ok: true, side: 'survivor' },
      status: 200,
    }
    expect(await callConfirm(link)).toEqual(waiting)

    // The request names no other account and holds no token for one.
    const [row] = await getOwnRequests(asker)
    expect(row).toMatchObject({
      loserEmailSnapshot: address,
      memberStarted: true,
      status: 'pending',
    })
    expect(row!.loser ?? null).toBeNull()
    expect(row!.loserTokenHash ?? null).toBeNull()
    expect(row!.loserTokenExpiresAt).toBe(row!.survivorTokenExpiresAt)

    // An account made later with the address changes nothing.
    const late = await account('Late')
    await payload.update({
      collection: 'users',
      data: {
        email: address,
        emails: [{ address, isPrimary: true }],
      } as never,
      id: late.id,
      overrideAccess: true,
    })
    expect(
      (await callConfirm({ id: link.id, token: createToken() })).status,
    ).toBe(400)
    expect(await callConfirm(link)).toEqual(waiting)
    const [unchanged] = await getOwnRequests(asker)
    expect(unchanged).toMatchObject({ status: 'pending' })
    expect(unchanged!.loser ?? null).toBeNull()

    // Past the expiry a real request has, the link is refused, and the daily
    // purge leaves no row.
    const past = new Date(Date.now() - 1000).toISOString()
    await payload.update({
      collection: 'user-merge-requests',
      data: { loserTokenExpiresAt: past, survivorTokenExpiresAt: past },
      id: row!.id,
      overrideAccess: true,
    })
    expect((await callConfirm(link)).status).toBe(400)
    await deleteExpired(payload)
    expect(await getOwnRequests(asker)).toEqual([])
    expect(
      await payload.find({
        collection: 'user-merge-requests',
        overrideAccess: true,
        where: { loserEmailSnapshot: { equals: address } },
      }),
    ).toMatchObject({ docs: [] })
    const kept = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { id: { in: [asker.person.id, late.id] } },
    })
    expect(kept.docs).toHaveLength(2)

    // Asked again, the account that now holds the address gets its link.
    await askAfterWait(asker, address)
    expect((await mail()).map((each) => each.to).sort()).toEqual(
      [address, asker.person.email].sort(),
    )
  })

  /** Returns the asker's mail since the last read, and the link in it. */
  const getOwnLink = async ({ person }: Member) => {
    const own = (await mail()).filter((each) => each.to === person.email)
    expect(own).toHaveLength(1)
    return confirmLink(own[0]!.text)
  }

  /** Returns every merge request that holds `address` as the other account's. */
  const getRequestsTo = async (address: string) =>
    (
      await payload.find({
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: true,
        where: { loserEmailSnapshot: { equals: address } },
      })
    ).docs

  it('starts the real merge when the right address follows a mistyped one a minute later', async () => {
    const asker = await signedIn('Ana')
    const other = await account('AnaSecond')
    const typo = `ana-typo-${stamp()}@example.test`
    await mail()
    await askAfterWait(asker, typo)
    const typoLink = await getOwnLink(asker)

    await askAfterWait(asker, other.email)
    const sent = await mail()
    expect(sent.map((each) => each.to).sort()).toEqual(
      [asker.person.email, other.email].sort(),
    )
    expect((await callConfirm(typoLink)).status).toBe(400)
    const toOther = sent.find((each) => each.to === other.email)!
    const toAsker = sent.find((each) => each.to === asker.person.email)!
    expect((await callConfirm(confirmLink(toOther.text))).status).toBe(200)
    expect(await callConfirm(confirmLink(toAsker.text))).toMatchObject({
      body: { bothConfirmed: true, merged: true },
      status: 200,
    })

    // The replaced request is gone after the daily purge.
    await deleteExpired(payload)
    expect(await getRequestsTo(typo)).toEqual([])
    expect((await getOwnRequests(asker)).map((row) => row.status)).toEqual([
      'completed',
    ])
  })

  it('leaves nothing that can complete a real request replaced by another address', async () => {
    const asker = await signedIn('Ravi')
    const other = await account('RaviSecond')
    await mail()
    await askAfterWait(asker, other.email)
    const first = await mail()
    const oldOther = confirmLink(
      first.find((each) => each.to === other.email)!.text,
    )
    const oldAsker = confirmLink(
      first.find((each) => each.to === asker.person.email)!.text,
    )
    // The other account confirms its side before the asker asks again.
    expect((await callConfirm(oldOther)).status).toBe(200)

    await askAfterWait(asker, `ravi-new-${stamp()}@example.test`)
    expect((await mail()).map((each) => each.to)).toEqual([asker.person.email])
    expect((await callConfirm(oldAsker)).status).toBe(400)
    expect((await callConfirm(oldOther)).status).toBe(400)
    const replaced = (await getOwnRequests(asker)).find(
      (row) => String(row.id) === oldAsker.id,
    )!
    expect(replaced).toMatchObject({ status: 'cancelled' })
    expect(replaced.loserTokenHash ?? null).toBeNull()
    expect(replaced.survivorTokenHash ?? null).toBeNull()
    expect(
      await payload.find({
        collection: 'users',
        overrideAccess: true,
        where: { id: { equals: other.id } },
      }),
    ).toMatchObject({ totalDocs: 1 })

    // Asked again for the first address, the other account gets a new link.
    await askAfterWait(asker, other.email)
    expect((await mail()).map((each) => each.to).sort()).toEqual(
      [asker.person.email, other.email].sort(),
    )
    await deleteExpired(payload)
    expect(
      (await getOwnRequests(asker)).map((row) => row.status).sort(),
    ).toEqual(['cancelled', 'pending'])
  })

  it('looks the same to the asker in every pairing of a free and a held address', async () => {
    const pairings = [
      ['free', 'free'],
      ['free', 'held'],
      ['held', 'free'],
      ['held', 'held'],
    ] as const
    type Answer = Awaited<ReturnType<typeof askAfterWait>>
    type Link = { id: string; token: string }
    const seen: {
      answers: Answer[]
      mails: ReturnType<typeof getMaskedMail>[][]
      newLink: Answer
      oldLink: Answer
    }[] = []
    for (const pairing of pairings) {
      const asker = await signedIn('Asker')
      const addresses: string[] = []
      for (const kind of pairing) {
        addresses.push(
          kind === 'free'
            ? `free-${stamp()}@example.test`
            : (await account('Holder')).email,
        )
      }
      await mail()
      const answers: Answer[] = []
      const mails: ReturnType<typeof getMaskedMail>[][] = []
      const links: Link[][] = []
      for (const address of addresses) {
        answers.push(await askAfterWait(asker, address))
        const own = (await mail()).filter(
          (each) => each.to === asker.person.email,
        )
        mails.push(own.map((each) => getMaskedMail(each, address)))
        links.push(own.map((each) => confirmLink(each.text)))
      }
      seen.push({
        answers,
        mails,
        newLink: await callConfirm(links[1]![0]!),
        oldLink: await callConfirm(links[0]![0]!),
      })
      // The replaced request leaves nothing once the daily purge runs.
      await deleteExpired(payload)
      const left = await getOwnRequests(asker)
      expect(left.filter((row) => row.status === 'pending')).toHaveLength(1)
      expect(
        left.filter(
          (row) => (row.loser ?? null) === null && row.status !== 'pending',
        ),
      ).toEqual([])
    }
    expect(seen).toEqual(pairings.map(() => seen[0]))
    expect(seen[0]!.oldLink.status).toBe(400)
    expect(seen[0]!.newLink.status).toBe(200)
  })

  it('answers as before and replaces nothing while a merge staff started is under way', async () => {
    const asker = await signedIn('Mira')
    const other = await account('MiraSecond')
    await mail()
    await startMerge({
      askedAddress: other.email,
      loser: other,
      req: await createPayloadRequest({ payload }),
      survivor: asker.person,
    })
    const staffMail = await mail()
    expect(staffMail).toHaveLength(2)
    expect(
      await askAfterWait(asker, `mira-new-${stamp()}@example.test`),
    ).toEqual({ body: { ok: true }, status: 200 })
    expect(await mail()).toEqual([])
    const rows = await getOwnRequests(asker)
    expect(rows.map((row) => [row.memberStarted, row.status])).toEqual([
      [false, 'pending'],
    ])
    const toAsker = staffMail.find((each) => each.to === asker.person.email)!
    expect((await callConfirm(confirmLink(toAsker.text))).status).toBe(200)
  })

  it('leaves nothing of an address with no account when the asker is erased', async () => {
    const asker = await signedIn('Ravi')
    const address = `ravi-other-${stamp()}@example.test`
    await askAfterWait(asker, address)
    expect(await getOwnRequests(asker)).toHaveLength(1)

    const req = await createPayloadRequest({ payload })
    await eraseAccount({ id: asker.person.id, payload, req })
    expect(
      await payload.find({
        collection: 'user-merge-requests',
        overrideAccess: true,
        where: {
          or: [
            { loserEmailSnapshot: { equals: address } },
            { survivorEmailSnapshot: { equals: asker.person.email } },
          ],
        },
      }),
    ).toMatchObject({ docs: [] })
  })
})

describe('writes to one member’s lists made at once', () => {
  /** The ids of an account's related people, by type, sorted. */
  const getEdges = async (id: number | string) =>
    (await getRelationships(id))
      .map(
        (row) =>
          `${row.type}:${String(typeof row.relatedUser === 'object' ? row.relatedUser?.id : row.relatedUser)}`,
      )
      .sort()

  /** Whether an invitation's link still opens. */
  const opens = async (token: string) =>
    (await call('/preview-relationship-invitation', null, { token })).status

  it('keep every invitation sent at once, and every link opens', async () => {
    const ana = await account('Ana')
    const tokens = await Promise.all(
      ['sibling', 'spouse', 'parent', 'relatedTo'].map((type) =>
        invite(ana, type),
      ),
    )
    expect(await getWaiting(ana.id)).toHaveLength(4)
    for (const token of tokens) expect(await opens(token)).toBe(200)
  })

  it('keep a withdrawn invitation gone while another is accepted at once', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const withdrawn = await invite(ana, 'sibling')
    const accepted = await invite(ana, 'spouse')
    const [first] = (
      await payload.findByID({
        collection: 'users',
        depth: 0,
        id: ana.id,
        overrideAccess: true,
      })
    ).relationshipInvitations as { id: string }[]
    const [cancel, answer] = await Promise.all([
      call('/cancel-relationship-invitation', ana, { id: first!.id }),
      call('/answer-relationship-invitation', ravi, {
        accept: true,
        token: accepted,
      }),
    ])
    expect([cancel.status, answer.status]).toEqual([200, 200])
    expect(await opens(withdrawn)).toBe(400)
    expect(await getWaiting(ana.id)).toEqual([])
    expect(await getEdges(ana.id)).toEqual([`spouse:${ravi.id}`])
  })

  it('record every invitation accepted at once on both people', async () => {
    const ana = await account('Ana')
    const people = await Promise.all(
      ['Ravi', 'Mira', 'Joe'].map((name) => account(name)),
    )
    const tokens: string[] = []
    for (const _person of people) tokens.push(await invite(ana, 'sibling'))
    const answers = await Promise.all(
      people.map((person, at) =>
        call('/answer-relationship-invitation', person, {
          accept: true,
          token: tokens[at],
        }),
      ),
    )
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200])
    expect(await getWaiting(ana.id)).toEqual([])
    expect(await getEdges(ana.id)).toEqual(
      people.map((person) => `sibling:${person.id}`).sort(),
    )
    for (const person of people) {
      expect(await getEdges(person.id)).toEqual([`sibling:${ana.id}`])
    }
  })

  it('answer a link opened twice at once only once', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const mira = await account('Mira')
    const token = await invite(ana, 'spouse')
    const answers = await Promise.all(
      [ravi, mira].map((person) =>
        call('/answer-relationship-invitation', person, {
          accept: true,
          token,
        }),
      ),
    )
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400])
    expect(await getEdges(ana.id)).toHaveLength(1)
  })

  it('end every relationship ended at once, on both sides', async () => {
    const ana = await account('Ana')
    const people = await Promise.all(
      ['Ravi', 'Mira', 'Joe'].map((name) => account(name)),
    )
    await payload.update({
      collection: 'users',
      data: {
        relationships: people.map((person) => ({
          relatedUser: person.id,
          type: 'sibling',
        })),
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const ended = await Promise.all(
      people.map((person) =>
        call('/end-relationship', ana, {
          relatedUser: person.id,
          type: 'sibling',
        }),
      ),
    )
    expect(ended.map((answer) => answer.status)).toEqual([200, 200, 200])
    expect(await getEdges(ana.id)).toEqual([])
    for (const person of people) expect(await getEdges(person.id)).toEqual([])
  })

  it('end one relationship from both sides at once', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    await payload.update({
      collection: 'users',
      data: { relationships: [{ relatedUser: ravi.id, type: 'spouse' }] },
      id: ana.id,
      overrideAccess: true,
    })
    const ended = await Promise.all([
      call('/end-relationship', ana, { relatedUser: ravi.id, type: 'spouse' }),
      call('/end-relationship', ravi, { relatedUser: ana.id, type: 'spouse' }),
    ])
    expect(ended.map((answer) => answer.status)).toEqual([200, 200])
    expect(await getEdges(ana.id)).toEqual([])
    expect(await getEdges(ravi.id)).toEqual([])
  })

  it('mirror every edge staff add to one person at once', async () => {
    const ana = await account('Ana')
    const people = await Promise.all(
      ['Ravi', 'Mira', 'Joe'].map((name) => account(name)),
    )
    await Promise.all(
      people.map((person) =>
        payload.update({
          collection: 'users',
          data: { relationships: [{ relatedUser: ana.id, type: 'knows' }] },
          id: person.id,
          overrideAccess: true,
        }),
      ),
    )
    expect(await getEdges(ana.id)).toEqual(
      people.map((person) => `knows:${person.id}`).sort(),
    )
  })

  it('keep an invitation sent while the daily purge runs', async () => {
    const ana = await account('Ana')
    await invite(ana, 'sibling')
    const [expired] = await getWaiting(ana.id)
    await payload.update({
      collection: 'users',
      data: {
        relationshipInvitations: [
          { ...expired, expiresAt: new Date(Date.now() - 1000).toISOString() },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    const [, ...tokens] = await Promise.all([
      deleteExpired(payload),
      invite(ana, 'spouse'),
      invite(ana, 'relatedTo'),
    ])
    for (const token of tokens) expect(await opens(token as string)).toBe(200)
  })

  it('keep an edge a member adds while an account related to them is deleted', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const mira = await account('Mira')
    await payload.update({
      collection: 'users',
      data: { relationships: [{ relatedUser: ravi.id, type: 'sibling' }] },
      id: ana.id,
      overrideAccess: true,
    })
    const token = await invite(ana, 'spouse')
    await Promise.all([
      payload.delete({
        collection: 'users',
        id: ravi.id,
        overrideAccess: true,
      }),
      call('/answer-relationship-invitation', mira, { accept: true, token }),
    ])
    expect(await getEdges(ana.id)).toEqual([`spouse:${mira.id}`])
    expect(await getEdges(mira.id)).toEqual([`spouse:${ana.id}`])
  })

  it('keep an edge a member adds to the surviving account during a merge', async () => {
    const survivor = await account('Ana')
    const loser = await account('Anna')
    const ravi = await account('Ravi')
    const mira = await account('Mira')
    await payload.update({
      collection: 'users',
      data: { relationships: [{ relatedUser: ravi.id, type: 'sibling' }] },
      id: loser.id,
      overrideAccess: true,
    })
    const token = await invite(survivor, 'spouse')
    await Promise.all([
      mergeUsers({
        loserId: String(loser.id),
        payload,
        req: await createPayloadRequest({ payload }),
        survivorId: String(survivor.id),
      }),
      call('/answer-relationship-invitation', mira, { accept: true, token }),
    ])
    expect(await getEdges(survivor.id)).toEqual(
      [`sibling:${ravi.id}`, `spouse:${mira.id}`].sort(),
    )
    expect(await getEdges(mira.id)).toEqual([`spouse:${survivor.id}`])
  })

  /**
   * Holds the first plain save of an account between its read and its
   * write, as a slow server holds it. The lock is a write of one column
   * and passes.
   */
  const holdFirstSave = () => {
    const write = payload.db.updateOne
    let reach!: () => void
    let release!: () => void
    const reached = new Promise<void>((resolve) => {
      reach = resolve
    })
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let first = true
    payload.db.updateOne = async (args) => {
      if (
        first &&
        args.collection === 'users' &&
        !(args.options as undefined | { atomic?: boolean })?.atomic
      ) {
        first = false
        reach()
        await held
      }
      return write.call(payload.db, args)
    }
    const restore = () => {
      release()
      payload.db.updateOne = write
    }
    return { reached, release, restore }
  }

  const saveField = (id: number | string, data: Record<string, unknown>) =>
    payload.update({
      collection: 'users',
      data: data as never,
      id,
      overrideAccess: true,
    })

  const settle = (started: Promise<unknown>) =>
    Promise.race([started, new Promise((resolve) => setTimeout(resolve, 500))])

  it('keep a new invitation when a save of the account crosses it', async () => {
    const ana = await account('Ana')
    // The account page sends such a save by itself on a first visit.
    const hold = holdFirstSave()
    try {
      const save = saveField(ana.id, { deviceTimezone: 'Europe/Madrid' })
      await hold.reached
      const invited = invite(ana, 'sibling')
      await settle(invited)
      hold.release()
      await save
      expect(await opens(await invited)).toBe(200)
    } finally {
      hold.restore()
    }
    expect(await getWaiting(ana.id)).toHaveLength(1)
    const saved = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: ana.id,
      overrideAccess: true,
    })
    expect(saved.deviceTimezone).toBe('Europe/Madrid')
  })

  it('keep both changes of two saves that cross, as from two tabs', async () => {
    const ana = await account('Ana')
    const hold = holdFirstSave()
    try {
      const first = saveField(ana.id, { deviceTimezone: 'Europe/Madrid' })
      await hold.reached
      const second = saveField(ana.id, { timezone: 'America/Chicago' })
      await settle(second)
      hold.release()
      await Promise.all([first, second])
    } finally {
      hold.restore()
    }
    const saved = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: ana.id,
      overrideAccess: true,
    })
    expect(saved.deviceTimezone).toBe('Europe/Madrid')
    expect(saved.timezone).toBe('America/Chicago')
  })

  it('lock the accounts of a save that adds an edge in the order of their ids', async () => {
    const ana = await account('Ana')
    const ravi = await account('Ravi')
    const anaFirst = String(ana.id) < String(ravi.id)
    const low = anaFirst ? ana : ravi
    const high = anaFirst ? ravi : ana
    const write = payload.db.updateOne
    const locked: string[] = []
    payload.db.updateOne = async (args) => {
      if (
        args.collection === 'users' &&
        (args.options as undefined | { atomic?: boolean })?.atomic
      ) {
        locked.push(JSON.stringify(args.where))
      }
      return write.call(payload.db, args)
    }
    try {
      // An answer to an invitation locks both accounts in this order too.
      await saveField(high.id, {
        relationships: [{ relatedUser: low.id, type: 'knows' }],
      })
    } finally {
      payload.db.updateOne = write
    }
    expect(locked[0]).toBe(JSON.stringify({ id: { equals: low.id } }))
    expect(await getEdges(low.id)).toEqual([`knows:${high.id}`])
  })
})

describe('a limit asked several times at once', () => {
  const DAY = 24 * 60 * 60 * 1000

  /**
   * Runs `work` with every database read of the key-value store's rows
   * slowed, however the store is reached, so that requests made at once all
   * read before any of them writes.
   */
  const slowStore = async <T>(work: () => Promise<T>): Promise<T> => {
    const { collectionSlug } = payload.kv as DatabaseKVAdapter
    const { db } = payload
    const findOne = db.findOne
    db.findOne = (async (args: Parameters<typeof findOne>[0]) => {
      const found = await findOne.call(db, args)
      if (args.collection === collectionSlug) {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      return found
    }) as typeof findOne
    try {
      return await work()
    } finally {
      db.findOne = findOne
    }
  }

  /** The one key of this plugin that `step` writes to the store. */
  const keyWritten = async (step: () => Promise<unknown>) => {
    const before = new Set(await payload.kv.keys())
    await step()
    const written = (await payload.kv.keys()).filter(
      (key) => key.startsWith('profile:') && !before.has(key),
    )
    expect(written).toHaveLength(1)
    return written[0]!
  }

  /** Leaves the key in place with its wait long over. */
  const runOut = (key: string) =>
    payload.kv.set(key, { at: Date.now() - 2 * DAY })

  /** The statuses of three asks made at once, the store slowed. */
  const threeAtOnce = (ask: () => Promise<Response>) =>
    slowStore(() => Promise.all([ask(), ask(), ask()])).then((answers) =>
      answers.map((answer) => answer.status).sort(),
    )

  it('mails a sign-in address once', async () => {
    const ana = await account('Ana')
    await runOut(await keyWritten(() => whichAddress({ email: ana.email })))
    await mail()
    expect(await threeAtOnce(() => whichAddress({ email: ana.email }))).toEqual(
      [200, 200, 200],
    )
    expect((await mail()).map((each) => each.to)).toEqual([ana.email])
  })

  it('mails a sign-in address once for more requests than the pool has connections', async () => {
    const ana = await account('Ana')
    await runOut(await keyWritten(() => whichAddress({ email: ana.email })))
    await mail()
    const answers = await slowStore(() =>
      Promise.all(
        Array.from({ length: 12 }, () => whichAddress({ email: ana.email })),
      ),
    )
    expect(answers.map((answer) => answer.status)).toEqual(
      Array.from({ length: 12 }, () => 200),
    )
    expect((await mail()).map((each) => each.to)).toEqual([ana.email])
  }, 20_000)

  it('mails each of ten accounts asked about at once', async () => {
    const people = await Promise.all(
      Array.from({ length: 10 }, (_, index) => account(`Ana${index}`)),
    )
    await mail()
    const answers = await slowStore(() =>
      Promise.all(
        people.map((person) => whichAddress({ email: person.email })),
      ),
    )
    expect(answers.map((answer) => answer.status)).toEqual(
      Array.from({ length: 10 }, () => 200),
    )
    expect((await mail()).map((each) => each.to).sort()).toEqual(
      people.map((person) => person.email).sort(),
    )
  }, 20_000)

  it('mails an added address once', async () => {
    const ana = await account('Ana')
    const added = `ana-added-${stamp()}@example.test`
    await payload.update({
      collection: 'users',
      data: {
        emails: [
          { address: ana.email, isPrimary: true },
          { address: added, isPrimary: false },
        ],
      } as never,
      id: ana.id,
      overrideAccess: true,
    })
    await runOut(await keyWritten(() => whichAddress({ email: added })))
    await mail()
    expect(await threeAtOnce(() => whichAddress({ email: added }))).toEqual([
      200, 200, 200,
    ])
    expect((await mail()).map((each) => each.to)).toEqual([added])
  })

  it('mails a closed account’s address once', async () => {
    const ana = await account('Ana')
    await payload.update({
      collection: 'users',
      data: { deletedAt: new Date(Date.now() - DAY).toISOString() } as never,
      id: ana.id,
      overrideAccess: true,
    })
    await runOut(await keyWritten(() => whichAddress({ email: ana.email })))
    await mail()
    expect(await threeAtOnce(() => whichAddress({ email: ana.email }))).toEqual(
      [200, 200, 200],
    )
    expect((await mail()).map((each) => each.to)).toEqual([ana.email])
  })

  it('sends one link to add an address', async () => {
    const asking = await signedIn('Ana')
    const waitKey = `profile:add-email:${asking.person.id}`
    await runOut(waitKey)
    await mail()
    const statuses = await threeAtOnce(() =>
      asMember('/request-add-email', asking, {
        newEmail: `ana-new-${stamp()}@example.test`,
      }),
    )
    expect(statuses).toEqual([200, 429, 429])
    expect(await mail()).toHaveLength(1)
  })

  it('starts one merge', async () => {
    const asking = await signedIn('Ravi')
    const waitKey = `profile:own-merge:${asking.person.id}`
    await runOut(waitKey)
    const statuses = await threeAtOnce(() =>
      asMember('/request-own-merge', asking, {
        email: `nobody-${stamp()}@example.test`,
      }),
    )
    expect(statuses).toEqual([200, 429, 429])
  })

  it('counts invitations for more requests than the pool has connections', async () => {
    const ana = await account('Ana')
    await payload.kv.set(`profile:invitations:${ana.id}`, {
      count: 9,
      since: Date.now() - 60 * 1000,
    })
    const answers = await slowStore(() =>
      Promise.all(
        Array.from({ length: 12 }, () =>
          call('/relationship-invitations', ana, { type: 'sibling' }),
        ),
      ),
    )
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(1)
    expect(await getWaiting(ana.id)).toHaveLength(1)
  }, 20_000)

  it('counts invitations one after another, up to the day’s cap', async () => {
    const ana = await account('Ana')
    await payload.kv.set(`profile:invitations:${ana.id}`, {
      count: 9,
      since: Date.now() - 60 * 1000,
    })
    const statuses = await threeAtOnce(() =>
      call('/relationship-invitations', ana, { type: 'sibling' }),
    )
    expect(statuses).toEqual([200, 429, 429])
    expect(await getWaiting(ana.id)).toHaveLength(1)
  })
})
