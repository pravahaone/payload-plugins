import {
  createCreatedByField,
  createUpdatedByField,
  type CollectionConfig,
  type FieldAccess,
  type GlobalConfig,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

type Authored = CollectionConfig | GlobalConfig

/**
 * Payload's authorship stamps, `createdBy` and `updatedBy`, read only by
 * whoever may change the document: a staff account's id is not a
 * visitor's to read, as `authors` is not. Payload adds the stamps with no
 * read rule; given here, they keep Payload's own stamping hooks. A stamp
 * the collection defines itself, or turns off, is left as it is.
 */
export const staffOnlyAuthorship = <T extends Authored>(config: T): T => {
  const update = config.access?.update as
    | ((args: { req: unknown }) => unknown)
    | undefined
  const read: FieldAccess = async ({ req }) =>
    Boolean(req.user && update && (await update({ req })))
  const turnedOff = config.authorship === false
  const own = (name: string) =>
    config.fields.some(
      (field) => fieldAffectsData(field) && field.name === name,
    )
  const keeps = (name: 'createdBy' | 'updatedBy') =>
    !turnedOff &&
    !own(name) &&
    !(
      typeof config.authorship === 'object' && config.authorship[name] === false
    )
  const overrides = { access: { read } }
  return {
    ...config,
    fields: [
      ...config.fields,
      ...(keeps('createdBy') ? [createCreatedByField({ overrides })] : []),
      ...(keeps('updatedBy') ? [createUpdatedByField({ overrides })] : []),
    ],
  }
}

/** The same, for the collections or globals of `slugs` that another plugin built. */
export const staffOnlyAuthorshipOf = <T extends Authored>(
  configs: T[] | undefined,
  slugs: readonly string[],
): T[] =>
  (configs ?? []).map((config) =>
    slugs.includes(config.slug) ? staffOnlyAuthorship(config) : config,
  )
