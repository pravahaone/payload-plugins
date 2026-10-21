// No imports: the panel's client bundle reads these types, and the block's
// config, which runs on the server, writes them.

/**
 * The import-map path of the select the panel draws `collection`, `view`
 * and `variant` with.
 */
export const REGISTRY_SELECT =
  '@pravahaone/payload-content/client#RegistrySelect'

/** A label the select shows: a string, or a key of the panel's translations. */
export type SelectLabel = string | { key: string }

/** The registry select's props: its options for each value of its siblings. */
export type RegistrySelectProps = {
  /**
   * The sibling fields whose values, joined by `:`, key the list to show;
   * none means the one list under `''`.
   */
  dependsOn?: readonly string[]
  options: Record<string, { label: SelectLabel; value: string }[]>
}
