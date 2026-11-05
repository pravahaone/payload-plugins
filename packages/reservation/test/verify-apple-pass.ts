import { createHash, createVerify } from 'node:crypto'
import forge from 'node-forge'

/**
 * Whether a pass's files are whole and signed: every file but the
 * manifest and the signature is in the manifest with its SHA-1, and the
 * signature is a PKCS#7 signature of the manifest by a certificate `wwdr`
 * issued, carrying `wwdr` itself.
 */
export const verifyApplePass = (
  files: Record<string, Uint8Array>,
  wwdr: string,
): boolean => {
  const manifestBytes = files['manifest.json']
  const signatureBytes = files['signature']
  if (!manifestBytes || !signatureBytes) return false
  const manifest = JSON.parse(
    Buffer.from(manifestBytes).toString('utf8'),
  ) as Record<string, string>
  const listed = Object.keys(files).filter(
    (name) => name !== 'manifest.json' && name !== 'signature',
  )
  if (
    listed.length !== Object.keys(manifest).length ||
    listed.some(
      (name) =>
        manifest[name] !==
        createHash('sha1').update(files[name]!).digest('hex'),
    )
  ) {
    return false
  }
  const message = forge.pkcs7.messageFromAsn1(
    forge.asn1.fromDer(
      forge.util.createBuffer(Buffer.from(signatureBytes).toString('binary')),
    ),
  ) as forge.pkcs7.PkcsSignedData & {
    rawCapture: { signerInfos: forge.asn1.Asn1[] }
  }
  const authority = forge.pki.certificateFromPem(wwdr)
  const authorityPem = forge.pki.certificateToPem(authority)
  const isAuthority = (cert: forge.pki.Certificate) =>
    forge.pki.certificateToPem(cert) === authorityPem
  const carried = message.certificates.some(isAuthority)
  const signer = message.certificates.find((cert) => {
    try {
      return !isAuthority(cert) && authority.verify(cert)
    } catch {
      return false
    }
  })
  const signerInfo = message.rawCapture.signerInfos[0]
  if (!carried || !signer || !signerInfo) return false
  // version, issuer and serial, digest, [0] signed attributes, signature
  // algorithm, signature: the attributes are signed as a SET.
  const [, , digest, attributes, , signature] =
    signerInfo.value as forge.asn1.Asn1[]
  const algorithm =
    forge.pki.oids[
      forge.asn1.derToOid(
        (digest!.value as forge.asn1.Asn1[])[0]!.value as string,
      )
    ]
  const signedDigest = (attributes!.value as forge.asn1.Asn1[]).find(
    (attribute) =>
      forge.asn1.derToOid(
        (attribute.value as forge.asn1.Asn1[])[0]!.value as string,
      ) === forge.pki.oids.messageDigest,
  )
  if (!algorithm || !signedDigest) return false
  const digestValue = (
    (signedDigest.value as forge.asn1.Asn1[])[1]!.value as forge.asn1.Asn1[]
  )[0]!.value as string
  if (
    !Buffer.from(digestValue, 'binary').equals(
      createHash(algorithm).update(manifestBytes).digest(),
    )
  ) {
    return false
  }
  const set = forge.asn1.create(
    forge.asn1.Class.UNIVERSAL,
    forge.asn1.Type.SET,
    true,
    attributes!.value as forge.asn1.Asn1[],
  )
  return createVerify(algorithm)
    .update(Buffer.from(forge.asn1.toDer(set).getBytes(), 'binary'))
    .verify(
      forge.pki.certificateToPem(signer),
      Buffer.from(signature!.value as string, 'binary'),
    )
}
