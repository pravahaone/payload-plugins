import { docsLlms } from '@/lib/source'

export const revalidate = false

/** An index of the guides, one line per page, for agents. */
export const GET = async () =>
  new Response(await docsLlms.index(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
