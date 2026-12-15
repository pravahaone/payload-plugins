import { Banner } from '@payloadcms/ui'
import type { UIFieldServerProps } from 'payload'

import { hasAnyPermission } from '../access'
import { NewsletterStatus } from '../client/newsletter-status'
import { ResumeIssue } from '../client/resume-issue'
import { getPostalAddressLines } from '../lib/postal-address'

/**
 * The newsletter panel on a listed document: its issues, and how many a
 * second send would reach, for those with `readIssues`; Resume and Send again
 * only for those who also have `resendIssues`. A server component, since the
 * app's permissions are checked on the server.
 */
export const NewsletterStatusField = ({ req }: UIFieldServerProps) => {
  const mayRead = hasAnyPermission(req, 'readIssues')
  return (
    <NewsletterStatus
      mayRead={mayRead}
      mayResend={mayRead && hasAnyPermission(req, 'resendIssues')}
    />
  )
}

/** An issue's own Resume, shown only to those `resendIssues` lets send. */
export const ResumeIssueField = ({ req }: UIFieldServerProps) =>
  hasAnyPermission(req, 'resendIssues') ? <ResumeIssue /> : null

/**
 * A warning above an issue when the mail it sends carries no postal address.
 */
export const PostalAddressWarning = async ({ req }: UIFieldServerProps) =>
  (await getPostalAddressLines(req.payload, req)).length > 0 ? null : (
    <Banner type="warning">
      {req.t('subscription:issues.noPostalAddress' as never)}
    </Banner>
  )
