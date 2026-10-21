/**
 * The user-agent tokens of crawlers that gather text to train models, as
 * their vendors document them. Search and AI-answer fetchers have tokens of
 * their own (`OAI-SearchBot`, `Claude-SearchBot`, Googlebot, Applebot, the
 * `-User` fetchers) and are not listed, so the site still appears in
 * answers. `Google-Extended` and `Applebot-Extended` have no crawler of
 * their own; refusing them affects neither Search nor its AI features.
 */
export const TRAINING_CRAWLERS: readonly string[] = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'PerplexityBot',
  'meta-externalagent',
  'CCBot',
  'Bytespider',
]
