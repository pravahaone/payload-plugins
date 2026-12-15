/**
 * A metadata key and value the app names, which the plugin writes on Stripe
 * objects and reads back.
 */
export type MetadataPair = { key: string; value: string }

/**
 * Returns the pair as given, or throws one Stripe would refuse: a key over
 * 40 characters or with square brackets, a value over 500. Both may go
 * between quotes in a search query, so neither may hold a quote or a
 * backslash. `option` names the option in the message.
 */
export const requireValidMetadataPair = (
  option: string,
  { key, value }: MetadataPair,
): MetadataPair => {
  if (!key || key.length > 40 || /[[\]'"\\]/.test(key)) {
    throw new Error(
      `payment: ${option}.key must be 1 to 40 characters, without square brackets, quotes or backslashes.`,
    )
  }
  if (!value || value.length > 500 || /['"\\]/.test(value)) {
    throw new Error(
      `payment: ${option}.value must be 1 to 500 characters, without quotes or backslashes.`,
    )
  }
  return { key, value }
}
