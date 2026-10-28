// @vitest-environment happy-dom
// @vitest-environment-options {"url": "http://localhost:3000/account"}
import { act } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { acceptTerms } from '@pravahaone/payload-profile/api'
import { useCurrentUser } from '@pravahaone/payload-profile/client/react'
import type { User } from '@pravahaone/payload-profile/types'

/**
 * A site draws its own account page from the headless tier, the requests
 * and the types alone, with no section and none of their libraries: the
 * README's "Building your own account UI", rendered against a stand-in
 * for the server.
 */

const member = {
  email: 'member@example.org',
  givenName: 'Ada',
  id: 7,
} as User

const greeting = (user: User): string => `Hello, ${user.givenName}`

const AccountPage = () => {
  const { isLoading, user } = useCurrentUser()
  if (isLoading) return <p>Loading</p>
  if (!user) return <p>Signed out</p>
  return (
    <main>
      <h1>{greeting(user)}</h1>
      <button onClick={() => void acceptTerms()} type="button">
        Accept the terms
      </button>
    </main>
  )
}

const calls: { method: string; url: string }[] = []
let root: Root
let host: HTMLElement

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  calls.length = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url: String(url) })
    return String(url).endsWith('/api/users/me')
      ? Response.json({ user: member })
      : Response.json({ version: '2026-01' })
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('an account page of the app’s own', () => {
  it('shows the signed-in member and sends a request, from ./client/react, ./api and ./types', async () => {
    const client = new QueryClient()
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <AccountPage />
        </QueryClientProvider>,
      ),
    )
    await vi.waitFor(() => expect(host.textContent).toContain('Hello, Ada'))
    expect(calls[0]).toEqual({
      method: 'GET',
      url: '/api/users/me',
    })

    await act(async () => host.querySelector('button')?.click())
    await vi.waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: 'POST',
        url: '/api/users/accept-terms',
      }),
    )
  })
})
