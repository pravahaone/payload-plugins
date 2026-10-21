/**
 * How long a cached read may outlive the write that should have refreshed
 * it. Every write revalidates its tag, but a write made with no server
 * running (a seed, a migration, a direct database edit) has nothing to
 * revalidate through; an hour bounds that, at one read per entry per hour.
 */
export const CACHE_TTL_SECONDS = 60 * 60
