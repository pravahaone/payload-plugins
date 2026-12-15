import { Cron } from 'croner'

/** How many of a schedule's next runs are read: two days of an hourly one. */
const RUNS_READ = 48

/**
 * Returns the fewest minutes between two runs of a cron schedule, over its
 * next 48 runs, so an uneven one (twice a day, at nine and five) answers the
 * same whatever the time it is read; `null` where it does not run twice.
 */
export const getMinutesBetweenRuns = (pattern: string): null | number => {
  const runs = new Cron(pattern, { paused: true }).nextRuns(RUNS_READ)
  const gaps = runs
    .slice(1)
    .map((run, index) => run.getTime() - runs[index]!.getTime())
  return gaps.length === 0 ? null : Math.round(Math.min(...gaps) / 60_000)
}
