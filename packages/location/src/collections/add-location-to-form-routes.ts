import type { Config, Field } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/** Returns the field of this name in a list of fields, if it is an array. */
const arrayNamed = (fields: Field[] | undefined, name: string) =>
  fields?.find(
    (field): field is Extract<Field, { type: 'array' }> =>
      fieldAffectsData(field) && field.name === name && field.type === 'array',
  )

/**
 * Adds a `location` relationship to the recipients (`routes.to`) of the
 * forms in `formsSlug`, so that a route may name a location as well as an
 * address: the submission then goes to the location's own `email`, and a
 * location that changes its address changes it once. Adds nothing where the
 * forms have no routes.
 */
export const addLocationToFormRoutes = (
  config: Config,
  formsSlug: string,
): void => {
  const forms = config.collections?.find(({ slug }) => slug === formsSlug)
  const to = arrayNamed(arrayNamed(forms?.fields, 'routes')?.fields, 'to')
  if (
    !to ||
    to.fields.some(
      (field) => fieldAffectsData(field) && field.name === 'location',
    )
  )
    return
  to.fields = [
    ...to.fields,
    {
      name: 'location',
      type: 'relationship',
      relationTo: LOCATIONS_SLUG,
      admin: {
        description: tr('location:formRouteLocationDescription'),
      },
    },
  ]
}
