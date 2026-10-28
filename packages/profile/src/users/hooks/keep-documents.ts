import { APIError, type CollectionBeforeDeleteHook } from 'payload'

// server-strings: staff — only staff delete an account for good, in the panel

/**
 * Refuses deleting an account for good while staff keep documents for it:
 * a tax receipt or a signed agreement is the organization's record, which
 * outlives closing the account and erasing it (the erased row stays, and
 * the documents with it). Staff reassign the documents to another profile
 * or remove them first; nothing is deleted with the account.
 */
export const keepDocuments: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: 'user-documents',
    overrideAccess: true,
    req,
    where: { owner: { equals: id } },
  })
  if (totalDocs === 0) return
  throw new APIError(
    `This account has ${totalDocs} document${totalDocs === 1 ? '' : 's'} kept as the organization's records. Reassign them to another profile, or remove them, before deleting the account for good.`,
    409,
  )
}
