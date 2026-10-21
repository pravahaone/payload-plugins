import { defineConfig } from 'vitest/config'

/** Boots Payload against the package's dev config; needs the `pravaha_content` database (or PRAVAHA_CONTENT_DATABASE_URL). */
export default defineConfig({
  test: {
    fileParallelism: false,
    include: ['test/int/**/*.int.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
