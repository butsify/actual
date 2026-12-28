import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  validatePushEndpoint,
  validateSubscriptionInput,
} from './subscriptions';
import {
  createVapidAuthHeader,
  decryptWebPushPayload,
  encryptWebPushPayload,
  generateVapidKeys,
  getOrCreateVapidKeys,
} from './vapid';

describe('vapid and Web Push crypto', () => {
  it('generates and persists VAPID keys across calls', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'actual-vapid-'));
    try {
      const first = await getOrCreateVapidKeys(dir);
      const second = await getOrCreateVapidKeys(dir);
      expect(second.publicKey).toBe(first.publicKey);
      expect(second.privateKeyPem).toBe(first.privateKeyPem);
      const pubBytes = Buffer.from(first.publicKey, 'base64url');
      expect(pubBytes.length).toBe(65);
      expect(pubBytes[0]).toBe(0x04);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('creates a verifiable ES256 VAPID Authorization header', () => {
    const keys = generateVapidKeys();
    const header = createVapidAuthHeader(
      'https://fcm.googleapis.com/fcm/send/test-token',
      keys,
      'mailto:actual@butsify.de',
      1_700_000_000,
    );
    expect(header.startsWith('vapid t=')).toBe(true);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, jwt, pubKey] = match!;
    expect(pubKey).toBe(keys.publicKey);

    const [h, p, s] = jwt.split('.');
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.exp).toBe(1_700_000_000 + 12 * 3600);
    expect(claims.sub).toBe('mailto:actual@butsify.de');

    const pubBuf = Buffer.from(keys.publicKey, 'base64url');
    const keyObj = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pubBuf.subarray(1, 33).toString('base64url'),
        y: pubBuf.subarray(33, 65).toString('base64url'),
      },
      format: 'jwk',
    });
    const ok = verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: keyObj, dsaEncoding: 'ieee-p1363' },
      Buffer.from(s, 'base64url'),
    );
    expect(ok).toBe(true);
  });

  it('round-trips RFC 8291 aes128gcm encrypted payload', () => {
    const uaEcdh = createECDH('prime256v1');
    uaEcdh.generateKeys();
    const uaPublic = uaEcdh.getPublicKey();
    const uaPrivate = uaEcdh.getPrivateKey();
    const authSecret = randomBytes(16);

    const plaintext = JSON.stringify({
      title: 'Actual',
      body: 'Es gibt 3 neue Transaktionen in Höhe von 84,50 €',
      url: '/accounts',
    });
    const encrypted = encryptWebPushPayload(
      plaintext,
      uaPublic.toString('base64url'),
      authSecret.toString('base64url'),
    );
    const decrypted = decryptWebPushPayload(
      encrypted,
      uaPrivate,
      uaPublic,
      authSecret,
    );
    expect(decrypted.toString('utf8')).toBe(plaintext);
  });

  it('validates trusted push endpoints and rejects SSRF targets', () => {
    expect(
      validatePushEndpoint('https://fcm.googleapis.com/fcm/send/abc'),
    ).toBe('https://fcm.googleapis.com/fcm/send/abc');
    expect(
      validatePushEndpoint('https://wns2-db5p.notify.windows.com/w/?token=xyz'),
    ).toContain('notify.windows.com');
    expect(() => validatePushEndpoint('http://fcm.googleapis.com/x')).toThrow();
    expect(() => validatePushEndpoint('https://127.0.0.1/push')).toThrow();
    expect(() =>
      validatePushEndpoint('https://evil.example.com/push'),
    ).toThrow();
    expect(
      validatePushEndpoint('https://push.custom.local/send', [
        'push.custom.local',
      ]),
    ).toBe('https://push.custom.local/send');

    const uaEcdh = createECDH('prime256v1');
    uaEcdh.generateKeys();
    const sub = validateSubscriptionInput({
      endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc',
      keys: {
        p256dh: uaEcdh.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    });
    expect(sub.endpoint).toContain('mozilla.com');
  });
});
