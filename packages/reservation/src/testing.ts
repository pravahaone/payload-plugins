import { generateKeyPairSync, randomBytes } from 'node:crypto'
import forge from 'node-forge'

import type { AppleWalletOptions, GoogleWalletOptions } from './options'

/**
 * Creates wallet settings for tests, new on each call and never written
 * anywhere: a throwaway certificate authority in place of Apple's WWDR
 * intermediate, a pass type certificate it signed, and a service account key
 * for Google's link. Neither wallet trusts any of it; a pass signed with it
 * verifies against its own `wwdr`.
 */
export const createTestWalletOptions = (): {
  apple: AppleWalletOptions & { wwdr: string }
  google: GoogleWalletOptions
} => {
  const keyPair = () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
    return {
      privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }) as string,
      publicKey: publicKey.export({ format: 'pem', type: 'spki' }) as string,
    }
  }
  const certificate = ({
    authority,
    commonName,
    issuer,
    keys,
  }: {
    authority: boolean
    commonName: string
    issuer?: { certificate: forge.pki.Certificate; privateKey: string }
    keys: { privateKey: string; publicKey: string }
  }) => {
    const cert = forge.pki.createCertificate()
    cert.publicKey = forge.pki.publicKeyFromPem(keys.publicKey)
    cert.serialNumber = `01${randomBytes(8).toString('hex')}`
    cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000)
    cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    const subject = [{ name: 'commonName', value: commonName }]
    cert.setSubject(subject)
    cert.setIssuer(issuer ? issuer.certificate.subject.attributes : subject)
    cert.setExtensions([{ cA: authority, name: 'basicConstraints' }])
    cert.sign(
      forge.pki.privateKeyFromPem(issuer?.privateKey ?? keys.privateKey),
      forge.md.sha256.create(),
    )
    return cert
  }
  const authorityKeys = keyPair()
  const authority = certificate({
    authority: true,
    commonName: 'Test WWDR (not Apple)',
    keys: authorityKeys,
  })
  const signerKeys = keyPair()
  const signer = certificate({
    authority: false,
    commonName: 'Pass Type ID: pass.test.pravaha.ticket',
    issuer: { certificate: authority, privateKey: authorityKeys.privateKey },
    keys: signerKeys,
  })
  return {
    apple: {
      certificate: forge.pki.certificateToPem(signer),
      key: signerKeys.privateKey,
      passTypeIdentifier: 'pass.test.pravaha.ticket',
      teamIdentifier: 'TESTTEAM00',
      wwdr: forge.pki.certificateToPem(authority),
    },
    google: {
      issuerId: '3388000000000000000',
      serviceAccount: {
        clientEmail: 'wallet@pravaha-test.iam.gserviceaccount.com',
        privateKey: keyPair().privateKey,
      },
    },
  }
}
