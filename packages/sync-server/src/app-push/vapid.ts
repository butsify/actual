import {
  createCipheriv,
  createDecipheriv,
  createECDH,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { atomicWriteFile } from '#util/atomic-write';

export type VapidKeys = {
  publicKey: string;
  privateKeyPem: string;
  createdAt?: string;
};

function base64UrlEncode(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString('base64url');
}

function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}

function rawPrivateKeyToPem(
  privateKeyBase64Url: string,
  publicKey: string,
): string {
  const pubBuf = base64UrlDecode(publicKey);
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format');
  }
  const x = pubBuf.subarray(1, 33).toString('base64url');
  const y = pubBuf.subarray(33, 65).toString('base64url');
  const keyObj = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: privateKeyBase64Url,
      x,
      y,
    },
    format: 'jwk',
  });
  return keyObj.export({ type: 'pkcs8', format: 'pem' }).toString();
}

export function generateVapidKeys(): VapidKeys {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  if (!jwk.x || !jwk.y) {
    throw new Error('Failed to export P-256 public key coordinates');
  }
  const rawPublic = Buffer.concat([
    Buffer.from([0x04]),
    base64UrlDecode(jwk.x),
    base64UrlDecode(jwk.y),
  ]);
  return {
    publicKey: base64UrlEncode(rawPublic),
    privateKeyPem: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    createdAt: new Date().toISOString(),
  };
}

export async function getOrCreateVapidKeys(
  dataDir: string,
  envOverride?: { publicKey?: string; privateKey?: string },
): Promise<VapidKeys> {
  if (envOverride?.publicKey && envOverride?.privateKey) {
    const privateKeyPem = envOverride.privateKey.includes('BEGIN ')
      ? envOverride.privateKey.replace(/\\n/g, '\n')
      : rawPrivateKeyToPem(envOverride.privateKey, envOverride.publicKey);
    return {
      publicKey: envOverride.publicKey.trim(),
      privateKeyPem,
    };
  }

  const filePath = path.join(dataDir, 'push-vapid.json');
  if (fs.existsSync(filePath)) {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, 'utf-8'),
    ) as Partial<VapidKeys>;
    if (
      typeof parsed.publicKey === 'string' &&
      parsed.publicKey.length > 0 &&
      typeof parsed.privateKeyPem === 'string' &&
      parsed.privateKeyPem.includes('BEGIN ')
    ) {
      return {
        publicKey: parsed.publicKey,
        privateKeyPem: parsed.privateKeyPem,
        createdAt: parsed.createdAt,
      };
    }
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const keys = generateVapidKeys();
  await atomicWriteFile(filePath, JSON.stringify(keys, null, 2));
  return keys;
}

export function createVapidAuthHeader(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(
    Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const claims = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: nowSeconds + 12 * 3600,
        sub: subject,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: keys.privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${unsigned}.${base64UrlEncode(signature)}`;
  return `vapid t=${jwt}, k=${keys.publicKey}`;
}

export function encryptWebPushPayload(
  plaintext: string | Buffer,
  p256dhBase64Url: string,
  authBase64Url: string,
): Buffer {
  const uaPublic = base64UrlDecode(p256dhBase64Url);
  const authSecret = base64UrlDecode(authBase64Url);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Invalid p256dh public key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid auth secret length');
  }

  const asEcdh = createECDH('prime256v1');
  asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey();
  const sharedSecret = asEcdh.computeSecret(uaPublic);
  const salt = randomBytes(16);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\0'),
      16,
    ),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );

  const payloadBytes =
    typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext;
  const record = Buffer.concat([payloadBytes, Buffer.from([0x02])]);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([
    cipher.update(record),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  const idLen = Buffer.from([asPublic.length]);

  return Buffer.concat([salt, rs, idLen, asPublic, encrypted]);
}

/**
 * Helper for unit-testing RFC 8291 aes128gcm round-trip encryption.
 */
export function decryptWebPushPayload(
  body: Buffer,
  uaPrivateKey: Buffer,
  uaPublicKey: Buffer,
  authSecret: Buffer,
): Buffer {
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const asPublic = body.subarray(21, 21 + idLen);
  const ciphertextWithTag = body.subarray(21 + idLen);
  const tag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
  const ciphertext = ciphertextWithTag.subarray(
    0,
    ciphertextWithTag.length - 16,
  );

  const uaEcdh = createECDH('prime256v1');
  uaEcdh.setPrivateKey(uaPrivateKey);
  const sharedSecret = uaEcdh.computeSecret(asPublic);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    uaPublicKey,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\0'),
      16,
    ),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );

  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(tag);
  const padded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) {
    end -= 1;
  }
  if (padded[end] !== 0x02) {
    throw new Error('Invalid RFC 8188 padding delimiter');
  }
  return padded.subarray(0, end);
}
