import type { UIFieldServerProps } from 'payload'

/**
 * A stated value's chip in the legal text's editor: its name and what it
 * states, rather than the block's name, so an editor reads the sentence
 * as the page will. A server component, handed the block's own fields.
 */
export const LegalValueLabel = ({ siblingData }: UIFieldServerProps) => {
  const { name, value } = (siblingData ?? {}) as {
    name?: unknown
    value?: unknown
  }
  return (
    <span>
      {typeof value === 'string' && value ? value : '…'}
      <span
        style={{
          color: 'var(--color-text-secondary)',
          marginInlineStart: '0.375rem',
        }}
      >
        {typeof name === 'string' ? name : ''}
      </span>
    </span>
  )
}
