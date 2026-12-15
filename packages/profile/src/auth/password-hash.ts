import { randomBytes, scrypt } from 'node:crypto'
import { verifyPassword as verifyBetterAuthHash } from 'better-auth/crypto'

import { isSecretEqual } from '@pravahaone/shared/payload'

/** scrypt's cost: OWASP's row for 64 MiB of memory. */
const COST = { N: 2 ** 16, p: 2, r: 8 } as const

const KEY_BYTES = 64

const derive = (
  password: string,
  salt: string,
  { N, p, r }: { N: number; p: number; r: number },
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFKC'),
      salt,
      KEY_BYTES,
      { N, maxmem: 256 * N * r, p, r },
      (error, key) => (error ? reject(error) : resolve(key)),
    )
  })

/**
 * Returns a password's hash, `scrypt$N$r$p$salt$key`: the cost is written into
 * it, so raising the cost later leaves every stored hash verifiable.
 */
export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt, COST)
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt}$${key.toString('hex')}`
}

/** Returns whether a stored hash was made at a lower cost than today's. */
export const needsRehash = (hash: string): boolean =>
  hash !== '' && !hash.startsWith(`scrypt$${COST.N}$${COST.r}$${COST.p}$`)

/**
 * Returns whether the password is the one hashed: one of `hashPassword`'s, or
 * one made by Better Auth's own hasher (`salt:key`) before this one was set.
 */
export const verifyPassword = async ({
  hash,
  password,
}: {
  hash: string
  password: string
}): Promise<boolean> => {
  const parts = hash.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return verifyBetterAuthHash({ hash, password })
  }
  const [, N, r, p, salt, key] = parts as [string, ...string[]]
  const actual = await derive(password, salt!, {
    N: Number(N),
    p: Number(p),
    r: Number(r),
  })
  return isSecretEqual(actual.toString('hex'), key!)
}
