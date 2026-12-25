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
  'deps',
  'docs',
  'donation',
  'fields',
  'location',
  'messaging',
  'payment',
  'profile',
  'publication',
  'release',
  'reservation',
  'shared',
  'store',
  'subscription',
  'tools',
  'translate',
]

// GitHub notifies an account named with an `@`, an npm scope included, and
// links an issue number or an address of its own, again for every fork.
const GITHUB_REFERENCE =
  /(?<![\w.+-])@[a-z\d][\w-]*|#\d+\b|(?<![\w.@-])(?:www\.)?github\.com\b/i

const config = {
  parserPreset: {
    parserOpts: {
      headerPattern: /^(\w*)(?:\(([^)]*)\))?!?: (.*)$/,
      breakingHeaderPattern: /^(\w*)(?:\(([^)]*)\))?!: (.*)$/,
      headerCorrespondence: ['type', 'scope', 'subject'],
    },
  },
  plugins: [
    {
      rules: {
        'github-reference': ({ raw }: { raw?: null | string }) => {
          const found = raw?.match(GITHUB_REFERENCE)?.[0]
          return [
            !found,
            `message must not notify an account or link to GitHub: ${found}`,
          ]
        },
      },
    },
  ],
  rules: {
    'body-leading-blank': [2, 'always'],
    'footer-leading-blank': [2, 'always'],
    'github-reference': [2, 'never'],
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
