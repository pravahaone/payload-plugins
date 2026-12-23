// TypeScript 7.1's syntax interface, as the guards in this folder use it:
// the enums, node tests and scanner of `typescript/ast`, and the parser,
// which runs in TypeScript's own process. `typescript/sync` starts that
// process once for a script, and it ends with the script. The guards were
// written against 6.0, so what 7.1 renamed or answers differently is given
// here as 6.0 gave it.
import * as ast from 'typescript/ast'
import { API } from 'typescript/sync'

export * from 'typescript/ast'

const { SyntaxKind } = ast

let api

/**
 * Parses one file, with 6.0's arguments. 7.1 has no language version to
 * choose and always sets `parent`, so the third and fourth are not read.
 */
export const createSourceFile = (
  fileName,
  text,
  _languageVersion,
  _setParentNodes,
  scriptKind,
) => {
  // 7.1 counts a byte order mark in a node's position and not in the text
  // the position is read from, so every `getText()` would be one off.
  if (text.charCodeAt(0) === 0xfeff) {
    throw new Error(
      `${fileName} begins with a byte order mark, which the guards cannot read past: save the file without it.`,
    )
  }
  api ??= new API()
  const kept = api.createSourceFile(
    fileName,
    text,
    scriptKind === undefined ? undefined : { scriptKind },
  )
  const { sourceFile } = kept
  // The nodes are this process's own and stay readable without the lease.
  kept.dispose()
  return sourceFile
}

/** In 7.1 this is a method of the node. */
export const forEachChild = (node, visitNode, visitNodes) =>
  node.forEachChild(visitNode, visitNodes)

// Three tests that 7.1 renamed.
export const isPropertySignature = ast.isPropertySignatureDeclaration
export const isStringLiteralLike = ast.isStringLiteralLikeNode
export const isTypeAssertionExpression = ast.isTypeAssertion

/** As in 6.0, the body of a function, a `try` or a `catch` is no statement. */
export const isStatement = (node) =>
  node.kind === SyntaxKind.Block
    ? node.parent.kind !== SyntaxKind.TryStatement &&
      node.parent.kind !== SyntaxKind.CatchClause &&
      !ast.isFunctionLike(node.parent)
    : ast.isStatement(node)

/** As in 6.0, the `Base<T>` of an `extends` clause is a type node. */
export const isTypeNode = (node) =>
  node.kind === SyntaxKind.ExpressionWithTypeArguments || ast.isTypeNode(node)

/** And it is no type reference, which 7.1 makes it in an interface. */
export const isTypeReferenceNode = (node) =>
  ast.isTypeReferenceNode(node) &&
  node.parent.kind !== SyntaxKind.HeritageClause

// The empty place in `const [, b] = pair` was an omitted expression in 6.0.
// In 7.1 it is a binding element with no name.
export const isBindingElement = (node) =>
  ast.isBindingElement(node) && node.name !== undefined
export const isOmittedExpression = (node) =>
  ast.isOmittedExpression(node) ||
  (ast.isBindingElement(node) && node.name === undefined)

// The enums of a program's options and of a checker's answers.
export {
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  SymbolFlags,
} from 'typescript/sync'

/**
 * Builds a program with 6.0's arguments and gives 6.0's two methods. The
 * checker, and the types and symbols it answers with, are 7.1's.
 */
export const createProgram = (rootNames, options) => {
  api ??= new API()
  const program = api.createProgram(rootNames, options)
  return {
    getSourceFile: (fileName) => program.getSourceFile(fileName),
    getTypeChecker: () => program.getProject().checker,
  }
}
