import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Its own cache, not the workspace's: after a lockfile change every
    // parallel run clears a shared one at once (ENOTEMPTY).
    fsModuleCachePath: 'node_modules/.vitest-cache',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    exclude: ['test/int/**', 'node_modules/**'],
  },
})
