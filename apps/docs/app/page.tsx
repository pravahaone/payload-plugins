import Link from 'next/link'

/**
 * The site is its guides; the root goes there. A static host answers with
 * no redirect, so the page asks the browser for one.
 */
export default function HomePage() {
  return (
    <>
      <meta
        content={`0; url=${process.env.NEXT_PUBLIC_BASE_PATH}/docs/`}
        httpEquiv="refresh"
      />
      <Link href="/docs">Guides</Link>
    </>
  )
}
