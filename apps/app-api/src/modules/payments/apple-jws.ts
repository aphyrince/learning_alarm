import { X509Certificate, verify } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';

// Apple Root CA - G3 (public certificate, SHA-256 63343abf…3e9179), downloaded from
// https://www.apple.com/certificateauthority/AppleRootCA-G3.cer
export const appleRootCaG3 = Buffer.from(
    'MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==',
    'base64',
);

// Apple marks App Store signing certificates with these OIDs:
// leaf 1.2.840.113635.100.6.11.1 and WWDR intermediate 1.2.840.113635.100.6.2.1.
const leafOid = Buffer.from('060a2a864886f76364060b01', 'hex');
const intermediateOid = Buffer.from('060a2a864886f76364060201', 'hex');
const maxClockSkewMs = 5 * 60 * 1000;

function invalid(): never {
    throw new HttpError(400, 'INVALID_STORE_TRANSACTION', 'Store transaction could not be verified.');
}

function decodeJson(part: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            return value as Record<string, unknown>;
        }
    } catch {
        // Falls through to the shared invalid-token error.
    }
    return invalid();
}

// Verifies an Apple StoreKit 2 / App Store Server Notification JWS using only node:crypto:
// ES256 signature by the x5c leaf, chain leaf -> WWDR intermediate -> pinned Apple root,
// Apple's OID markers, and certificate validity at the (verified) signing time.
export function verifyAppleSignedData(
    jws: string,
    options: { roots?: readonly Buffer[]; now?: () => Date } = {},
): Record<string, unknown> {
    const roots = options.roots ?? [appleRootCaG3];
    const now = options.now ?? (() => new Date());
    const parts = jws.split('.');
    if (parts.length !== 3 || parts.some((part) => !part)) return invalid();
    const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
    const header = decodeJson(headerPart);
    const chain = header.x5c;
    if (
        header.alg !== 'ES256' ||
        !Array.isArray(chain) ||
        chain.length !== 3 ||
        chain.some((entry) => typeof entry !== 'string')
    ) {
        return invalid();
    }

    let certificates: X509Certificate[];
    try {
        certificates = (chain as string[]).map(
            (entry) => new X509Certificate(Buffer.from(entry, 'base64')),
        );
    } catch {
        return invalid();
    }
    const [leaf, intermediate, root] = certificates as [X509Certificate, X509Certificate, X509Certificate];
    if (!roots.some((pinned) => pinned.equals(root.raw))) return invalid();
    if (
        !leaf.raw.includes(leafOid) ||
        !intermediate.raw.includes(intermediateOid) ||
        !leaf.checkIssued(intermediate) ||
        !intermediate.checkIssued(root) ||
        !leaf.verify(intermediate.publicKey) ||
        !intermediate.verify(root.publicKey)
    ) {
        return invalid();
    }
    if (leaf.publicKey.asymmetricKeyType !== 'ec') return invalid();

    let signatureValid = false;
    try {
        signatureValid = verify(
            'sha256',
            Buffer.from(`${headerPart}.${payloadPart}`),
            { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' },
            Buffer.from(signaturePart, 'base64url'),
        );
    } catch {
        return invalid();
    }
    if (!signatureValid) return invalid();

    const payload = decodeJson(payloadPart);
    const signedDate = typeof payload.signedDate === 'number' ? payload.signedDate : now().getTime();
    if (signedDate > now().getTime() + maxClockSkewMs) return invalid();
    const effective = signedDate;
    for (const certificate of certificates) {
        if (
            effective < Date.parse(certificate.validFrom) ||
            effective > Date.parse(certificate.validTo)
        ) {
            return invalid();
        }
    }
    return payload;
}
