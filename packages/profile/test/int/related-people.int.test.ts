import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { messagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { relatedPeople } from '../../src/account'
import { eraseAccount } from '../../src/account/erase-account'
import { purgeExpired } from '../../src/account/purge-expired'
import type { User } from '../../src/types'

/**
 * The member's side of `users.relationships`: what a member reads of it,
 * ending one, and the journal both people get.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'profile-related-'))
  messagingOptions(payload).mail.sink = sink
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
  return (await endpoint.handler(req)) as Response
}

const relationshipsOf = async (id: number | string) =>
  (
    (await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })) as User
  ).relationships ?? []

const journalOf = async (id: number | string) =>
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
    expect(await relatedPeople(req)).toEqual([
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
    expect(await relationshipsOf(ravi.id)).toEqual([
      expect.objectContaining({ relatedUser: ana.id, type: 'children' }),
    ])
    expect(await journalOf(ana.id)).toEqual([
      `Relationship added: parent ${ravi.id}.`,
    ])
    expect(await journalOf(ravi.id)).toEqual([
      `Relationship added: children ${ana.id}.`,
    ])

    // Ravi ends it from his side.
    const ended = await call('/end-relationship', ravi, {
      relatedUser: ana.id,
      type: 'children',
    })
    expect(ended.status).toBe(200)
    expect(await relationshipsOf(ana.id)).toEqual([])
    expect(await relationshipsOf(ravi.id)).toEqual([])
    expect(await journalOf(ana.id)).toContain(
      `Relationship removed: parent ${ravi.id}.`,
    )
    expect(await journalOf(ravi.id)).toContain(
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
    expect(await relationshipsOf(ana.id)).toHaveLength(1)
  })
})

/** The token of an invitation's link. */
const tokenOf = (url: string) => new URL(url).searchParams.get('token')!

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
  return tokenOf(((await answer.json()) as { url: string }).url)
}

const waitingOf = async (id: number | string) =>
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
    const [row] = await waitingOf(ana.id)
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
    expect(await relationshipsOf(ana.id)).toEqual([
      expect.objectContaining({ relatedUser: ravi.id, type: 'spouse' }),
    ])
    expect(await relationshipsOf(ravi.id)).toEqual([
      expect.objectContaining({ relatedUser: ana.id, type: 'spouse' }),
    ])
    expect(await journalOf(ana.id)).toEqual([
      `Relationship added: spouse ${ravi.id}.`,
    ])
    expect(await journalOf(ravi.id)).toEqual([
      `Relationship added: spouse ${ana.id}.`,
    ])
    expect(await waitingOf(ana.id)).toEqual([])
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

    const rows = await waitingOf(ana.id)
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
    await purgeExpired(payload)
    expect(await waitingOf(ana.id)).toEqual([])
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
    expect(await relationshipsOf(ana.id)).toEqual([])
    expect(await waitingOf(ana.id)).toEqual([])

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
    expect(await waitingOf(ana.id)).toEqual([])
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
      day: new Date().toISOString().slice(0, 10),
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
    const known = await call('/which-address', null, { email: ana.email })
    const unknown = await call('/which-address', null, {
      email: `nobody-${stamp()}@example.test`,
    })
    expect(known.status).toBe(200)
    expect(unknown.status).toBe(200)
    expect(await known.json()).toEqual(await unknown.json())
    const sent = await mail()
    expect(sent.map((each) => each.to)).toEqual([ana.email])
    expect(sent[0]!.subject).toBe('You have an account here')

    // Once a day to an address.
    await call('/which-address', null, { email: ana.email })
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
    await call('/which-address', null, { email: ana.email })
    await call('/which-address', null, { email: added })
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
})

describe('the doors that answer the same for every address', () => {
  it('mail only after the answer, where the site sends mail after the response', async () => {
    const ana = await account('Ana')
    await mail()
    const tasks: (() => Promise<void>)[] = []
    const options = messagingOptions(payload).mail as {
      afterResponse?: (task: () => Promise<void>) => void
    }
    options.afterResponse = (task) => void tasks.push(task)
    try {
      await call('/which-address', null, { email: ana.email })
      const { authOf } = await import('../../src/auth')
      const reset = await authOf(payload).handler(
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
})

describe('a merge the member starts', () => {
  /** A member signed in just now, as a step-up asks, with the request's cookie. */
  const signedIn = async (name: string) => {
    const { authOf } = await import('../../src/auth')
    const auth = authOf(payload)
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
  const ask = async (
    { cookie, person }: { cookie: string; person: User },
    email: string,
  ) => {
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-own-merge',
    )!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { email },
      headers: new Headers({ cookie }),
      user: { ...person, collection: 'users' },
    })
    return (await endpoint.handler(req)) as Response
  }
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
    return (await endpoint.handler(req)) as Response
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
    expect(toSurvivor.text).toContain('This account would stay')
    expect(toLoser.text).toContain('This account would be closed')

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

  it('answers an address with no account as one with, and refuses its own address, a second ask at once, and a visitor', async () => {
    const asking = await signedIn('Ravi')
    const nobody = await ask(asking, `nobody-${stamp()}@example.test`)
    expect(nobody.status).toBe(200)
    expect(await nobody.json()).toEqual({ ok: true })
    expect(
      (
        await payload.find({
          collection: 'user-merge-requests',
          overrideAccess: true,
          where: { survivor: { equals: asking.person.id } },
        })
      ).docs,
    ).toEqual([])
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
})
