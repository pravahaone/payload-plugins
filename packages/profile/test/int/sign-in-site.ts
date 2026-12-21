import { createHmac } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  postgresAdapter,
  type PostgresAdapterArgs,
} from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import { profilePlugin, type ProfileOptions } from '../../src'
import { getAuth } from '../../src/auth'

const ORIGIN = 'http://localhost:3000'
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

export const PASSWORD = 'int-test-password-1'

/**
 * Starts a site of its own with the given ways in, in a schema of its own:
 * which Better Auth plugins and routes exist is settled when the site
 * starts, so the shared test site cannot stand in for it. `database` is what
 * the site sets on its Postgres adapter beside that.
 */
export const startSignInSite = async (
  schemaName: string,
  signIn: NonNullable<ProfileOptions['signIn']>,
  database: Pick<PostgresAdapterArgs, 'allowIDOnCreate'> = {},
) => {
  const payload: Payload = await getPayload({
    config: buildConfig({
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PROFILE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_profile',
        },
        push: true,
        schemaName,
        ...database,
      }),
      plugins: [
        messagingPlugin({ site: { name: 'Example Organization' } }),
        profilePlugin({
          access: {
            eraseUsers: signedIn,
            manageCredentials: signedIn,
            manageUserRecords: signedIn,
            memorializeUsers: signedIn,
            mergeUsers: signedIn,
            readUsers: signedIn,
            reassignUserRecords: signedIn,
            updateUsers: signedIn,
            writeUserRecords: signedIn,
          },
          auth: { baseUrl: ORIGIN },
          signIn,
        }),
      ],
      secret: `pravaha-profile-${schemaName}`,
      serverURL: ORIGIN,
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
  const sink = mkdtempSync(join(tmpdir(), `pravaha-profile-${schemaName}-`))
  getMessagingOptions(payload).mail.sink = sink

  const call = (path: string, body?: object, cookie = ''): Promise<Response> =>
    getAuth(payload).handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        ...(body ? { body: JSON.stringify(body) } : {}),
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          ...(cookie ? { cookie } : {}),
        },
        method: body ? 'POST' : 'GET',
      }),
    )

  /** The newest link with a token mailed to an address. */
  const mailedLink = (to: string): undefined | URL => {
    const links = readdirSync(sink)
      .sort()
      .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
      .filter((mail: { to: string }) => mail.to === to)
      .reverse()
      .flatMap(
        (mail: { text: string }) => mail.text.match(/https?:\/\/\S+/g) ?? [],
      )
    const link = links.find((each) => each.includes('token='))
    return link ? new URL(link) : undefined
  }

  /** The text of every mail sent to an address, once the queue has run. */
  const mailsTo = async (to: string): Promise<string[]> => {
    await payload.jobs.run({ limit: 1000, overrideAccess: true, queue: 'mail' })
    return readdirSync(sink)
      .sort()
      .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
      .filter((mail: { to: string }) => mail.to === to)
      .map((mail: { text: string }) => mail.text)
  }

  /** Presses a mailed sign-in link, as the button on its page does. */
  const press = (link: URL): Promise<Response> =>
    call(`/magic-link/verify${link.search}`)

  const idOf = async (email: string): Promise<string> =>
    String(
      (
        await payload.find({
          collection: 'users',
          depth: 0,
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).docs[0]!.id,
    )

  return { call, idOf, mailedLink, mailsTo, payload, press }
}

/** The cookies to send next: those `given`, with what a response set over them. */
export const getCookies = (response: Response, given = ''): string => {
  const jar = new Map(
    given
      .split('; ')
      .filter(Boolean)
      .map((pair) => [pair.split('=')[0]!, pair] as const),
  )
  for (const each of response.headers.getSetCookie()) {
    const pair = each.split(';')[0]!
    jar.set(pair.split('=')[0]!, pair)
  }
  return [...jar.values()].join('; ')
}

/** The six-digit code an authenticator app shows now for a `totpURI`. */
export const getTotpCode = (uri: string): string => {
  const secret = new URL(uri).searchParams.get('secret')!
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of secret.replace(/=+$/, '')) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0')
  }
  const key = Buffer.from(
    bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)),
  )
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const hmac = createHmac('sha1', key).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 0xf
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(
    6,
    '0',
  )
}
