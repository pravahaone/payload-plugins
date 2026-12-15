import { getId } from '@pravahaone/shared'

type SubscriptionRow = {
  confirmedAt?: string | null
  status?: string | null
  tag?: { id?: number | string } | number | string | null
}

const getTagId = (row: SubscriptionRow): string => String(getId(row.tag))

/**
 * Returns whether a person holds a confirmed subscription to a tag, with the
 * tag and the status on the same row. A query on `subscriptions.tag` and
 * `subscriptions.status` can match them on different rows (someone who left B
 * and holds A matches "subscribed to B"), so a query only narrows.
 *
 * Ids are compared as strings: a number from Postgres, a string from a URL,
 * an object at depth > 0. With `asOf`, a row confirmed later does not count,
 * since an issue goes to whoever was subscribed when it was made; a row with
 * no `confirmedAt`, set by hand or imported, counts.
 */
export const isSubscribedToTag = (
  subscriptions: SubscriptionRow[] | null | undefined,
  tagId: number | string,
  asOf?: null | string,
): boolean =>
  (subscriptions ?? []).some(
    (row) =>
      getTagId(row) === String(tagId) &&
      row.status === 'subscribed' &&
      !(
        asOf &&
        row.confirmedAt &&
        Date.parse(row.confirmedAt) > Date.parse(asOf)
      ),
  )

/**
 * Returns whether a person holds a confirmed subscription to any of the tags.
 */
export const isSubscribedToAnyTag = (
  subscriptions: SubscriptionRow[] | null | undefined,
  tagIds: readonly (number | string)[],
  asOf?: null | string,
): boolean => tagIds.some((id) => isSubscribedToTag(subscriptions, id, asOf))
