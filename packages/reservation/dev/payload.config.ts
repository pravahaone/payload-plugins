import { buildConfig } from 'payload'

import { appConfig, appPlugins } from './app'

/** The dev app's config from `app.ts`, with its plugins in the order listed. */
export default buildConfig(appConfig(appPlugins().flat()))
