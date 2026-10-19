import { defineConfig } from 'vitest/config'

/** Boots Payload against the package's dev configs; needs the `pravaha_translate` database (or PRAVAHA_TRANSLATE_DATABASE_URL). */
export default defineConfig({
  test: {
    fileParallelism: false,
    include: ['test/int/**/*.int.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
