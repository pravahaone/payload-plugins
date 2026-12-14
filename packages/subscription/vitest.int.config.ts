import { defineConfig } from 'vitest/config'

/** Boots Payload against the package's dev config; needs the `pravaha_subscription` database (or PRAVAHA_SUBSCRIPTION_DATABASE_URL). */
export default defineConfig({
  test: {
    // Sessions read time in UTC whatever zone the server keeps: Payload
    // cannot read back a date Postgres prints with an offset in seconds.
    env: { PGOPTIONS: '-c TimeZone=UTC' },
    fileParallelism: false,
    include: ['test/int/**/*.int.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
