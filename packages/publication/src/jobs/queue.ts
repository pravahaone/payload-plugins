import type { Payload, PayloadRequest } from 'payload'

import { epubLocalesOf, type EpubSubject } from '../options'
import { GENERATE_EPUB_TASK, type GenerateEpubInput } from './generate-epub'

/**
 * Queue the ePub generation of a publication, one job per language it is
 * generated in. Queued on every publish: the task's concurrency key keeps
 * one pending and one running job per publication and language, and the
 * task skips a run whose entries are unchanged since the stored file.
 */
export const queueEpubForPublication = async (
  payload: Payload,
  publication: EpubSubject,
  req?: PayloadRequest,
): Promise<void> => {
  for (const locale of epubLocalesOf(payload, publication)) {
    const input: GenerateEpubInput = {
      locale,
      publicationId: String(publication.id),
    }
    await payload.jobs.queue({
      input,
      req,
      task: GENERATE_EPUB_TASK,
      overrideAccess: true,
    } as never)
  }
}
