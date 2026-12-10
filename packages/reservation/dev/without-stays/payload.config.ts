import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildConfig } from 'payload'

import { appConfig, appPlugins } from '../app'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The dev app's config with `stays` off. The plugin's source is also
 * type-checked against its generated types (`tsconfig.without-stays.json`),
 * which have no rooms, stay types or stays.
 */
export default buildConfig(
  appConfig(appPlugins({ stays: false }).flat(), {
    typesFile: path.resolve(dirname, 'payload-types.ts'),
  }),
)
