import type { Payload, PayloadRequest } from 'payload'

import {
  emailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  formatMessage,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'

import bn from '../../messages/email/bn.json' with { type: 'json' }
import en from '../../messages/email/en.json' with { type: 'json' }
import es from '../../messages/email/es.json' with { type: 'json' }
import fr from '../../messages/email/fr.json' with { type: 'json' }
import hi from '../../messages/email/hi.json' with { type: 'json' }
import ta from '../../messages/email/ta.json' with { type: 'json' }
import te from '../../messages/email/te.json' with { type: 'json' }
import { formatAmount } from '../lib/format-amount'
import { defaultLocaleOf, isSiteLocale } from '../locales'
import { paymentOptions } from '../options'

type Words = (typeof en)['reportNotFound']

// The email strings, kept apart from the page strings the browser bundle
// carries.
const WORDS: Record<string, { reportNotFound: Words }> = {
  bn,
  en,
  es,
  fr,
  hi,
  ta,
  te,
}

const ReportNotFound = ({
  accountUrl,
  amount,
  context,
  days,
  label,
  locale,
  reference,
  words,
}: {
  accountUrl: string
  amount: string
  context: EmailContext
  days: number
  label: string
  locale: string
  reference: string
  words: Words
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={words.heading}>
      <Heading>{words.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, words.body, { amount, days, reference })}
      </Paragraph>
      <Facts
        items={[
          { label: words.for, value: label },
          { label: words.amount, value: amount },
          { label: words.number, value: reference },
        ]}
      />
      <Paragraph>{words.check}</Paragraph>
      <ActionButton href={accountUrl}>{words.button}</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {words.settled}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells a member, in their language, that the Zelle they reported has not
 * shown at the bank after `bank.unfoundAfterBusinessDays` business days, and
 * sends them to their account to check the number.
 */
export const sendReportNotFoundEmail = async ({
  locale: preferred,
  payload,
  report,
  req,
  to,
}: {
  locale?: null | string
  payload: Payload
  report: {
    amount: number
    currency: string
    id: number | string
    label?: null | string
    reference?: null | string
  }
  /** The write that flags the report: the mail is queued with it. */
  req: PayloadRequest
  to: string
}): Promise<void> => {
  const locale = isSiteLocale(payload, preferred)
    ? preferred
    : defaultLocaleOf(payload)
  const words = (WORDS[locale] ?? en).reportNotFound
  const context = await siteEmailContext(payload, locale)
  const { html, text } = await renderEmail(
    <ReportNotFound
      accountUrl={`${payload.config.serverURL}/${locale}/account`}
      amount={formatAmount(report.amount, report.currency, locale)}
      context={context}
      days={paymentOptions(payload).bank.unfoundAfterBusinessDays}
      label={report.label ?? ''}
      locale={locale}
      reference={report.reference ?? ''}
      words={words}
    />,
  )
  await deliverEmail(
    payload,
    { html, subject: words.subject, text, to },
    { req },
  )
}
