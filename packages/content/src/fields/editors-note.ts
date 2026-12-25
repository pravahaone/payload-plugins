import type {
  Access,
  AccessArgs,
  CollectionSlug,
  FieldAccess,
  TextareaField,
} from 'payload'

import { tr } from '../translations/labels'

/**
 * Builds a field's rule from `reach`, the collection's own for who writes a
 * document. Where that is a constraint, the document is asked for with it, by
 * its latest version as an update is; a filter or a sort names no document
 * and is refused.
 */
const canWriteDocument =
  (reach: Access): FieldAccess =>
  async ({ collection, id, req }) => {
    const slug = collection!.slug as CollectionSlug
    const reached = await reach({ id, req, slug } as AccessArgs)
    if (typeof reached === 'boolean') return reached
    if (id === undefined) return false
    const { docs } = await req.payload.find({
      collection: slug,
      depth: 0,
      draft: true,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      select: {},
      where: { and: [{ id: { equals: id } }, reached] },
    })
    return docs.length > 0
  }

/**
 * Returns the `note` field: what those who work on a page or a post tell each
 * other about it, shown in the admin panel to whoever `reach`, the
 * collection's rule for who writes a document, lets write that one. Its read
 * rule also stops anyone else from filtering or sorting by it. A read with
 * `overrideAccess` returns it, as Payload does with every field.
 */
export const editorsNote = (reach: Access): TextareaField => ({
  name: 'note',
  type: 'textarea',
  access: {
    create: async ({ collection, req }) =>
      Boolean(await reach({ req, slug: collection!.slug } as AccessArgs)),
    read: canWriteDocument(reach),
    update: canWriteDocument(reach),
  },
  admin: {
    description: tr('content:editorsNoteDescription'),
    position: 'sidebar',
  },
  label: tr('content:editorsNote'),
})
