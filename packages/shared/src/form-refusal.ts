/**
 * The error a form's `useMutation` throws from its `mutationFn`, carrying
 * the sentence the form shows, for a check of its own or a refusal the
 * server named; the mutation's `error` and `isPending` are then the form's
 * message and its busy state.
 */
export class FormRefusal extends Error {
  override name = 'FormRefusal'

  /** The control the refusal is about, for its `aria-invalid`. */
  readonly field?: string

  constructor(message: string, field?: string) {
    super(message)
    this.field = field
  }
}

/**
 * Returns the sentence a form shows for its mutation's error: a refusal's
 * own words, `unreachable` for anything else (a request that got no
 * answer), and null while there is no error.
 */
export const getFormErrorMessage = (
  error: unknown,
  unreachable: string,
): null | string =>
  error === null || error === undefined
    ? null
    : error instanceof FormRefusal
      ? error.message
      : unreachable
