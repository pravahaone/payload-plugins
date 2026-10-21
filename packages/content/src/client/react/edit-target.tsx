'use client'

import { createContext, use, useEffect, useState, type ReactNode } from 'react'

/** The document the current route renders, for a staff bar's edit link. */
export type EditTargetValue = {
  collection: string
  id: string
  /** What the link calls it: "Edit page", "Edit post". */
  label: string
}

const EditTargetContext = createContext<{
  target: EditTargetValue | null
  setTarget: (target: EditTargetValue | null) => void
}>({ target: null, setTarget: () => undefined })

/**
 * The provider of the edit target, mounted once in the layout; a route
 * announces its document through it.
 */
export const EditTargetProvider = ({ children }: { children: ReactNode }) => {
  const [target, setTarget] = useState<EditTargetValue | null>(null)
  return (
    <EditTargetContext value={{ target, setTarget }}>
      {children}
    </EditTargetContext>
  )
}

/**
 * Announces the document a route shows, for the bar in the layout to link
 * to, and withdraws it when the route goes: a layout cannot read its
 * page's props, and the route segments carry a slug, not an id.
 */
export const useAnnounceEditTarget = ({
  collection,
  id,
  label,
}: EditTargetValue): void => {
  const { setTarget } = use(EditTargetContext)
  useEffect(() => {
    setTarget({ collection, id, label })
    return () => setTarget(null)
  }, [collection, id, label, setTarget])
}

/** Returns the document the current route announced, or null. */
export const useEditTarget = (): EditTargetValue | null =>
  use(EditTargetContext).target
