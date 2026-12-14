import { defineConfig } from 'vitest/config'

/** Boots Payload against the package's dev configs; needs the `pravaha_translate` database (or PRAVAHA_TRANSLATE_DATABASE_URL). */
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
