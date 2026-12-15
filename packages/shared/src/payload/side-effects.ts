import type { RequestContext } from 'payload'

declare module 'payload' {
  interface RequestContext {
    /**
     * Whether a write skips every side effect: no cache revalidated, no
     * translation, newsletter or ePub queued. A seed or an import sets it.
     */
    disableSideEffects?: boolean
  }
}

/**
 * Returns whether a write asked for no side effects: `disableSideEffects`,
 * or the hook's own context key `own`, such as `disableRevalidate`.
 */
export const hasSideEffectsDisabled = (
  context: RequestContext | undefined,
  own?: string,
): boolean => Boolean(context?.disableSideEffects || (own && context?.[own]))
