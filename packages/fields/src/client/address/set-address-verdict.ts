import { buildSiblingPath } from './build-sibling-path'

/**
 * What a check says of an address: it is confirmed, or staff should look at
 * it.
 */
export type AddressVerdict = 'confirmed' | 'needs-review'

/**
 * Records a check's verdict on the address beside the field at `path`, in
 * the two columns `addressValidation()` adds, and returns the time it
 * wrote. The time is the browser's, as the admin panel writes a document's own
 * times. The document's save stores both; an account saving its own
 * record cannot write them.
 */
export const setAddressVerdict = ({
  dispatchFields,
  path,
  status,
}: {
  /** The form's `dispatchFields`, from `useForm()`. */
  dispatchFields: (action: {
    path: string
    type: 'UPDATE'
    value: string
  }) => void
  /** The check's own path, as its field props give it. */
  path: string
  status: AddressVerdict
}): string => {
  const checkedAt = new Date().toISOString()
  dispatchFields({
    path: buildSiblingPath(path, 'addressValidationStatus'),
    type: 'UPDATE',
    value: status,
  })
  dispatchFields({
    path: buildSiblingPath(path, 'addressValidationCheckedAt'),
    type: 'UPDATE',
    value: checkedAt,
  })
  return checkedAt
}
