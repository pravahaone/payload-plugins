/**
 * The browser requests of the plugin's pages, as plain functions with no
 * React: the ways to pay, and the payments a member reports sending outside
 * the processor. The hooks of the `client/react` entry are built on them.
 * @packageDocumentation
 */
export { paymentInstructions } from './instructions'
export {
  openPaymentReports,
  paymentReport,
  REPORT_METHODS,
  reportPayment,
  withdrawPaymentReport,
  type PaymentReportBody,
  type PaymentReportView,
  type ReportMethod,
} from './reports'
