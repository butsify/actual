import fs from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';

import { config } from '#load-config';
import { atomicWriteFile } from '#util/atomic-write';

import {
  createVapidAuthHeader,
  encryptWebPushPayload,
  getOrCreateVapidKeys,
} from './vapid';

export type StoredPushSubscription = {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
};

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

const TRUSTED_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

function getAllowedExtraHosts(): Set<string> {
  const raw = String(config.get('push.allowedHosts') || '');
  return new Set(
    raw
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function validatePushEndpoint(
  endpoint: unknown,
  extraAllowedHosts: Iterable<string> = getAllowedExtraHosts(),
): string {
  if (
    typeof endpoint !== 'string' ||
    endpoint.length === 0 ||
    endpoint.length > 2048
  ) {
    throw new Error('invalid-endpoint');
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('invalid-endpoint');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('invalid-endpoint');
  }
  if (url.port && url.port !== '443') {
    throw new Error('invalid-endpoint');
  }
  const hostname = url.hostname.toLowerCase();
  if (!hostname || isIP(hostname) !== 0) {
    throw new Error('invalid-endpoint');
  }
  const extras = new Set(Array.from(extraAllowedHosts, h => h.toLowerCase()));
  const trusted =
    TRUSTED_EXACT_HOSTS.has(hostname) ||
    hostname.endsWith('.notify.windows.com') ||
    extras.has(hostname);
  if (!trusted) {
    throw new Error('untrusted-endpoint-host');
  }
  return url.toString();
}

export function validateSubscriptionInput(body: unknown): {
  endpoint: string;
  p256dh: string;
  auth: string;
} {
  if (!body || typeof body !== 'object') {
    throw new Error('invalid-subscription');
  }
  const obj = body as { endpoint?: unknown; keys?: unknown };
  const endpoint = validatePushEndpoint(obj.endpoint);
  if (!obj.keys || typeof obj.keys !== 'object') {
    throw new Error('invalid-subscription-keys');
  }
  const keys = obj.keys as { p256dh?: unknown; auth?: unknown };
  if (typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
    throw new Error('invalid-subscription-keys');
  }
  const p256dhBuf = Buffer.from(keys.p256dh, 'base64url');
  const authBuf = Buffer.from(keys.auth, 'base64url');
  if (p256dhBuf.length !== 65 || p256dhBuf[0] !== 0x04) {
    throw new Error('invalid-p256dh');
  }
  if (authBuf.length !== 16) {
    throw new Error('invalid-auth');
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

function subscriptionsPath(): string {
  return path.join(config.get('dataDir'), 'push-subscriptions.json');
}

export function readSubscriptions(): StoredPushSubscription[] {
  const filePath = subscriptionsPath();
  if (!fs.existsSync(filePath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeSubscriptions(
  subscriptions: StoredPushSubscription[],
): Promise<void> {
  fs.mkdirSync(config.get('dataDir'), { recursive: true });
  await atomicWriteFile(
    subscriptionsPath(),
    JSON.stringify(subscriptions, null, 2),
  );
}

export async function upsertSubscription(
  userId: string,
  input: { endpoint: string; p256dh: string; auth: string },
): Promise<number> {
  const list = readSubscriptions();
  const filtered = list.filter(item => item.endpoint !== input.endpoint);
  filtered.push({
    userId,
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    createdAt: new Date().toISOString(),
  });
  await writeSubscriptions(filtered);
  return filtered.filter(item => item.userId === userId).length;
}

export async function removeSubscription(
  userId: string,
  endpoint: string,
): Promise<number> {
  const list = readSubscriptions();
  const filtered = list.filter(
    item => !(item.userId === userId && item.endpoint === endpoint),
  );
  if (filtered.length !== list.length) {
    await writeSubscriptions(filtered);
  }
  return filtered.filter(item => item.userId === userId).length;
}

export async function sendPushNotification(
  payload: PushPayload,
  options?: { userId?: string },
): Promise<{ sent: number; failed: number; removed: number }> {
  const all = readSubscriptions();
  const targets = options?.userId
    ? all.filter(item => item.userId === options.userId)
    : all;

  if (targets.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const keys = await getOrCreateVapidKeys(config.get('dataDir'), {
    publicKey: config.get('push.vapidPublicKey'),
    privateKey: config.get('push.vapidPrivateKey'),
  });
  const subject = config.get('push.vapidSubject');
  const encodedPayload = JSON.stringify(payload);

  let sent = 0;
  let failed = 0;
  const expiredEndpoints = new Set<string>();

  for (const sub of targets) {
    try {
      validatePushEndpoint(sub.endpoint);
      const body = encryptWebPushPayload(encodedPayload, sub.p256dh, sub.auth);
      const authHeader = createVapidAuthHeader(sub.endpoint, keys, subject);

      const response = await fetch(sub.endpoint, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          Authorization: authHeader,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '3600',
        },
        body: new Uint8Array(body),
      });

      if (response.status === 404 || response.status === 410) {
        expiredEndpoints.add(sub.endpoint);
      } else if (response.ok) {
        sent += 1;
      } else {
        failed += 1;
        console.warn(`Web Push delivery failed: HTTP ${response.status}`);
      }
    } catch (err) {
      failed += 1;
      console.warn(
        'Web Push delivery error:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  if (expiredEndpoints.size > 0) {
    const remaining = readSubscriptions().filter(
      item => !expiredEndpoints.has(item.endpoint),
    );
    await writeSubscriptions(remaining);
  }

  return { sent, failed, removed: expiredEndpoints.size };
}
