import { pravahaModule } from '@pravahaone/oxlint-config/module'

const config = pravahaModule()

export default {
  ...config,
  overrides: [
    ...(config.overrides ?? []),
    {
      // Resolves a zone name the account gives to the runtime's spelling;
      // it reads nothing of the browser's.
      files: ['src/lib/timezones.ts'],
      rules: { 'pravaha/zone-reads': 'off' },
    },
  ],
}
