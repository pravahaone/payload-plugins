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
 * Returns the config with Payload's authorship stamps, `createdBy` and
 * `updatedBy`, readable only by staff: whoever may update the document, or
 * whom `staff` allows where a member may update their own. Payload adds the
 * stamps with no read rule; added here, they keep Payload's own stamping
 * hooks. A stamp the config defines itself, or turns off, is left as it is.
 */
export const restrictAuthorshipToStaff = <T extends Authored>(
  config: T,
  staff?: FieldAccess,
): T => {
  const update = config.access?.update as
    | ((args: { req: unknown }) => unknown)
    | undefined
  const canReadAuthorship: FieldAccess =
    staff ??
    (async ({ req }) => Boolean(req.user && update && (await update({ req }))))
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
  const overrides = { access: { read: canReadAuthorship } }
  return {
    ...config,
    fields: [
      ...config.fields,
      ...(keeps('createdBy') ? [createCreatedByField({ overrides })] : []),
      ...(keeps('updatedBy') ? [createUpdatedByField({ overrides })] : []),
    ],
  }
}

/**
 * Applies `restrictAuthorshipToStaff` to the configs whose slug is in
 * `slugs`, such as those another plugin built.
 */
export const restrictPluginAuthorshipToStaff = <T extends Authored>(
  configs: T[] | undefined,
  slugs: readonly string[],
  staff?: FieldAccess,
): T[] =>
  (configs ?? []).map((config) =>
    slugs.includes(config.slug)
      ? restrictAuthorshipToStaff(config, staff)
      : config,
  )
