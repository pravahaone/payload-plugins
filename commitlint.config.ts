// Conventional Commits 1.0.0, as Payload writes them: `type(scope): subject`
// in at most 72 characters, the subject starting lower-case and ending
// without a full stop, `!` before the colon for a breaking change. A scope
// is the bare name of the folder the commit changes; a commit that spans
// folders has none.
const types = [
  'build',
  'chore',
  'ci',
  'docs',
  'feat',
  'fix',
  'perf',
  'refactor',
  'test',
]

const scopes = [
  'content',
  'core',
  'create',
  'deps',
  'docs',
  'donation',
  'fields',
  'infra',
  'location',
  'messaging',
  'next',
  'payment',
  'profile',
  'publication',
  'release',
  'reservation',
  'shared',
  'starter',
  'store',
  'subscription',
  'theme',
  'tools',
  'translate',
  'ui',
]

const config = {
  parserPreset: {
    parserOpts: {
      headerPattern: /^(\w*)(?:\(([^)]*)\))?!?: (.*)$/,
      breakingHeaderPattern: /^(\w*)(?:\(([^)]*)\))?!: (.*)$/,
      headerCorrespondence: ['type', 'scope', 'subject'],
    },
  },
  rules: {
    'body-leading-blank': [2, 'always'],
    'footer-leading-blank': [2, 'always'],
    'header-max-length': [2, 'always', 72],
    'header-trim': [2, 'always'],
    'scope-case': [2, 'always', 'lower-case'],
    'scope-enum': [2, 'always', scopes],
    'subject-case': [
      2,
      'never',
      ['sentence-case', 'start-case', 'pascal-case', 'upper-case'],
    ],
    'subject-empty': [2, 'never'],
    'subject-full-stop': [2, 'never', '.'],
    'type-case': [2, 'always', 'lower-case'],
    'type-empty': [2, 'never'],
    'type-enum': [2, 'always', types],
  },
}

export default config
