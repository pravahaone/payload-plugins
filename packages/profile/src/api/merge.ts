import { send, type Outcome } from '@pravahaone/shared'

/** Confirms, from the link emailed to one account, that it may be merged. */
export const confirmMerge = (
  requestId: string,
  token: string,
): Promise<Outcome<{ bothConfirmed?: boolean }>> =>
  send(
    `/user-merge-requests/${encodeURIComponent(requestId)}/confirm`,
    'POST',
    { token },
  )
