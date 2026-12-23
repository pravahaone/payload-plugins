// The adapter the checks in this folder parse TypeScript through.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createSourceFile } from './lib/typescript.mjs'

test('reads a statement as it is written', () => {
  const [first] = createSourceFile('plain.ts', 'const a = 1\n').statements
  assert.equal(first.getText(), 'const a = 1')
})

// With the mark, 7.1 gives every node's text one character late, and a
// check that reads it would find nothing and pass.
test('refuses a file that begins with a byte order mark, by name', () => {
  assert.throws(
    () => createSourceFile('src/marked.tsx', '\uFEFFconst a = 1\n'),
    /src\/marked\.tsx begins with a byte order mark/,
  )
})
