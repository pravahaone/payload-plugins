/**
 * Returns whether `startTime` is still at least `deadlineHours` away, so a
 * guest may edit or cancel the booking themselves. The caller passes the
 * deadline, so a per-booking override or a test passes its own.
 */
export const isWithinSelfServiceWindow = (
  startTime: Date | string,
  deadlineHours: number,
  now: Date = new Date(),
): boolean => {
  const start = startTime instanceof Date ? startTime : new Date(startTime)
  if (Number.isNaN(start.getTime())) return false

  const deadline = new Date(start.getTime() - deadlineHours * 60 * 60 * 1000)
  return now.getTime() < deadline.getTime()
}
