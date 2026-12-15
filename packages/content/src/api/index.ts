/**
 * The requests a front end's pages make of the plugin, as plain functions
 * with no React: a form's submission, leaving the preview, the quick
 * search and the pages that may answer a form's text. The hooks of
 * `./client/react` are built on them.
 *
 * @packageDocumentation
 */
export { exitPreview } from './preview'
export { submitForm } from './form-submission'
export { fetchPageSuggestions, fetchPaletteResults } from './search'
