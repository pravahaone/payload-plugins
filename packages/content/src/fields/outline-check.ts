import type { UIField } from 'payload'

/** The notice of headings that break the outline, in the sidebar. */
export const outlineCheck: UIField = {
  name: 'outlineCheck',
  type: 'ui',
  admin: {
    components: {
      Field: '@pravahaone/payload-content/client#OutlineCheck',
    },
    position: 'sidebar',
  },
}
