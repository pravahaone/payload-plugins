import type { Payload, PayloadRequest } from 'payload'

import { getEpubLocales, type EpubSubject } from '../options'
import { GENERATE_EPUB_TASK, type GenerateEpubInput } from './generate-epub'

/**
 * Queues the ePub generation of a publication, one job per locale it gets
 * an ePub in. Called on every save: the task's concurrency key keeps one
 * pending and one running job per publication and locale.
 */
export const queueEpubForPublication = async (
  payload: Payload,
  publication: EpubSubject,
  req?: PayloadRequest,
): Promise<void> => {
  for (const locale of getEpubLocales(payload, publication)) {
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
