import { redirect } from 'next/navigation'

/** The site is its guides; the root goes there. */
export default function HomePage() {
  redirect('/docs')
}
