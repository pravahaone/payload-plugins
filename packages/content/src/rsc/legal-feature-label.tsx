import type { UIFieldServerProps } from 'payload'

import { getPolicyLabel } from '../legal/policy'
import { tr } from '../translations/labels'

/**
 * A feature tag's chip in the legal text's editor: "Covers" and the
 * feature's label, so an editor sees which passage answers for which
 * switch. A server component, handed the block's own fields.
 */
export const LegalFeatureLabel = ({
  i18n,
  payload,
  siblingData,
}: UIFieldServerProps) => {
  const { feature } = (siblingData ?? {}) as { feature?: unknown }
  return (
    <span>
      {tr('content:legal.featureLabel')({ t: i18n.t })}
      <span style={{ marginInlineStart: '0.375rem' }}>
        {typeof feature === 'string' && feature
          ? getPolicyLabel(payload, 'features', feature, i18n)
          : '…'}
      </span>
    </span>
  )
}
