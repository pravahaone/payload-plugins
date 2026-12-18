import { defaultLoggerOptions, type Config } from 'payload'

/**
 * Where a log line holds a job's input: the job Payload logs for a failed
 * attempt, its log and task status, and the `args` of its `TaskError`.
 */
const JOB_INPUT_PATHS = ['job.input', 'job.log', 'job.taskStatus', 'err.args']

/**
 * Adds pino `redact` paths to the app's logger options, so the line Payload
 * logs for each failed attempt of a job leaves out the job's input: a queued
 * message's recipients and text, links included. An app with no `logger`
 * keeps Payload's default output. One that passes a logger instance or
 * `'sync'` is left as it is and, with `warn`, warned at start-up.
 */
export const redactJobInput = (
  payloadConfig: Config,
  { warn }: { warn: boolean },
): void => {
  const given = payloadConfig.logger
  if (!given) {
    payloadConfig.logger = {
      destination: defaultLoggerOptions,
      options: { redact: { paths: JOB_INPUT_PATHS, remove: true } },
    }
    return
  }
  if (given !== 'sync' && 'options' in given) {
    const { redact } = given.options
    const paths = Array.isArray(redact) ? redact : (redact?.paths ?? [])
    payloadConfig.logger = {
      ...given,
      options: {
        ...given.options,
        redact: {
          ...(Array.isArray(redact) ? {} : redact),
          paths: [...new Set([...paths, ...JOB_INPUT_PATHS])],
          ...(redact ? {} : { remove: true }),
        },
      },
    }
    return
  }
  if (!warn) return
  const previous = payloadConfig.onInit
  payloadConfig.onInit = async (payload) => {
    await previous?.(payload)
    payload.logger.warn(
      `messaging: the app's logger is its own, so a failed mail job's message can be logged. Redact ${JOB_INPUT_PATHS.join(', ')} in it.`,
    )
  }
}
