import { pravahaModule } from '@pravahaone/oxlint-config/module'

const config = pravahaModule()

export default {
  ...config,
  overrides: [
    ...(config.overrides ?? []),
    {
      // `safeEqual`, the one caller of `timingSafeEqual`.
      files: ['src/payload/tokens.ts'],
      rules: { 'no-restricted-imports': 'off' },
    },
  ],
}
