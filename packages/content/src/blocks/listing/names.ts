/** Returns a slug as a field name: `legal-documents` → `legalDocuments`. */
export const filterGroupName = (slug: string): string =>
  slug.replace(/[^a-zA-Z0-9]+(.)?/g, (_, next: string | undefined) =>
    next ? next.toUpperCase() : '',
  )
