import { docsLlms } from '@/lib/source'

export const revalidate = false

/** Every guide as markdown in one file, for agents. */
export const GET = async () =>
  new Response(await docsLlms.full(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
