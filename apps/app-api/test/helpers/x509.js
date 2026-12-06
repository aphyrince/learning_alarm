import { generateKeyPairSync, sign } from 'node:crypto';

// Minimal DER builder so tests can mint a throwaway CA chain that mirrors Apple's structure
// (root -> intermediate -> leaf with Apple's marker OIDs) without any external dependency.
function length(size) {
    if (size < 128) return Buffer.from([size]);
    const bytes = [];
    for (let rest = size; rest > 0; rest >>= 8) bytes.unshift(rest & 255);
    return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, ...parts) => {
    const body = Buffer.concat(parts);
    return Buffer.concat([Buffer.from([tag]), length(body.length), body]);
};
const seq = (...parts) => tlv(0x30, ...parts);
const set = (...parts) => tlv(0x31, ...parts);
const oid = (hex) => tlv(0x06, Buffer.from(hex, 'hex'));
// Small serial numbers (< 128) only, so a single byte is already a minimal positive INTEGER.
const integer = (value) => tlv(0x02, Buffer.from([value]));
const pad = (value) => String(value).padStart(2, '0');
const utc = (date) =>
    tlv(
        0x17,
        Buffer.from(
            `${pad(date.getUTCFullYear() % 100)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
                `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`,
        ),
    );
const name = (commonName) => seq(set(seq(oid('550403'), tlv(0x0c, Buffer.from(commonName)))));
const ecdsaSha256 = seq(oid('2a8648ce3d040302'));

export const leafOidHex = '2a864886f76364060b01';
export const intermediateOidHex = '2a864886f76364060201';

function certificate({ subject, issuer, publicKey, signerKey, serial, notBefore, notAfter, markerOid }) {
    const extensions = markerOid
        ? tlv(0xa3, seq(seq(oid(markerOid), tlv(0x04, Buffer.from([0x05, 0x00])))))
        : Buffer.alloc(0);
    const tbs = seq(
        tlv(0xa0, tlv(0x02, Buffer.from([2]))),
        integer(serial),
        ecdsaSha256,
        name(issuer),
        seq(utc(notBefore), utc(notAfter)),
        name(subject),
        publicKey.export({ type: 'spki', format: 'der' }),
        extensions,
    );
    const signature = sign('sha256', tbs, signerKey);
    return seq(tbs, ecdsaSha256, tlv(0x03, Buffer.from([0]), signature));
}

export function createAppleTestChain({
    leafMarker = true,
    intermediateMarker = true,
    notBefore = new Date('2020-01-01T00:00:00Z'),
    notAfter = new Date('2040-01-01T00:00:00Z'),
    rootName = 'Test Apple Root',
} = {}) {
    const root = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const intermediate = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const leaf = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const rootDer = certificate({
        subject: rootName, issuer: rootName, publicKey: root.publicKey, signerKey: root.privateKey,
        serial: 1, notBefore, notAfter,
    });
    const intermediateDer = certificate({
        subject: 'Test WWDR', issuer: rootName, publicKey: intermediate.publicKey, signerKey: root.privateKey,
        serial: 2, notBefore, notAfter, markerOid: intermediateMarker ? intermediateOidHex : undefined,
    });
    const leafDer = certificate({
        subject: 'Test Leaf', issuer: 'Test WWDR', publicKey: leaf.publicKey, signerKey: intermediate.privateKey,
        serial: 3, notBefore, notAfter, markerOid: leafMarker ? leafOidHex : undefined,
    });
    const x5c = [leafDer, intermediateDer, rootDer].map((der) => der.toString('base64'));
    return {
        root: rootDer,
        x5c,
        leafKey: leaf.privateKey,
        // Signs a StoreKit-style JWS with ES256 (raw R||S signature).
        jws(payload, { header = {}, key = leaf.privateKey, chain = x5c } = {}) {
            const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
            const data = `${encode({ alg: 'ES256', x5c: chain, ...header })}.${encode(payload)}`;
            const signature = sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' });
            return `${data}.${signature.toString('base64url')}`;
        },
    };
}
