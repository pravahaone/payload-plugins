/** Payload's file route, `<origin>/api/<collection>/file/<filename>`. */
const FILE_ROUTE =
  /^https?:\/\/[^/]+(\/api\/[^/?#]+\/file\/[^/?#]+(?:[?#].*)?)$/

/**
 * Returns an upload's URL as a page draws it: Payload's file route, which
 * it writes absolute once the config has a `serverURL`, as a path, so
 * `next/image` treats it as a local image instead of fetching it from the
 * site itself (and refusing a private address). A bucket's or a CDN's URL
 * is left whole.
 */
export const getSitePath = (url: string): string =>
  FILE_ROUTE.exec(url)?.[1] ?? url
