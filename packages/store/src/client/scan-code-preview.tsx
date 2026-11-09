'use client'

import { useEffect, useRef, useState } from 'react'
import JsBarcode from 'jsbarcode'
import QRCode from 'qrcode'

import { useFormFields } from '@payloadcms/ui'

const BARCODE_FORMAT_MAP: Record<string, string> = {
  code128: 'CODE128',
  ean13: 'EAN13',
  'upc-a': 'UPC',
}

const CODE_BACKDROP = 'w-fit rounded-md bg-white p-3' // color: a code scans on white

/**
 * The admin preview of a product's or variant's scan code, drawn from the
 * sibling `scanCode` and `scanCodeFormat` fields so staff can print a
 * label from the browser. A UI field holds no data of its own, hence the
 * form read. White background: a scanner needs dark on light and a quiet
 * zone, and a transparent code on the dark admin theme does not scan.
 */
export function ScanCodePreview() {
  const [scanCode, scanCodeFormat] = useFormFields(([fields]) => [
    fields?.scanCode?.value as string | undefined,
    fields?.scanCodeFormat?.value as string | undefined,
  ])

  const barcodeRef = useRef<SVGSVGElement>(null)
  const isBarcode = Boolean(scanCodeFormat) && scanCodeFormat !== 'qr'
  // Error correction "Q": the code ends up printed on a label that gets
  // creased or dirty. Drawn for the value it was asked for, so a slower
  // drawing for an older value is never shown for a newer one.
  const [qr, setQr] = useState<{ code: string; svg: string } | null>(null)
  useEffect(() => {
    if (isBarcode || !scanCode) return
    let current = true
    QRCode.toString(scanCode, {
      errorCorrectionLevel: 'Q',
      margin: 2,
      type: 'svg',
      width: 160,
    }).then(
      (svg) => {
        if (current) setQr({ code: scanCode, svg })
      },
      // A value the library cannot encode leaves the preview empty.
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [isBarcode, scanCode])
  const qrSvg = qr && qr.code === scanCode ? qr.svg : null

  useEffect(() => {
    if (!isBarcode || !scanCode || !barcodeRef.current) {
      return
    }

    try {
      JsBarcode(barcodeRef.current, scanCode, {
        format: BARCODE_FORMAT_MAP[scanCodeFormat as string] || 'CODE128',
        displayValue: true,
        margin: 8,
      })
    } catch {
      // A value the symbology cannot encode (a non-13-digit EAN-13)
      // throws; the preview stays empty rather than breaking the edit view.
    }
  }, [scanCode, scanCodeFormat, isBarcode])

  if (!scanCode) {
    return null
  }

  return (
    <div className={CODE_BACKDROP}>
      {isBarcode ? (
        <svg ref={barcodeRef} />
      ) : qrSvg ? (
        // The library's own markup for the code, made from the field's value.
        <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
      ) : null}
    </div>
  )
}
