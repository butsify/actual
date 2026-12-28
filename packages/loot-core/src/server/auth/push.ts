import * as asyncStorage from '#platform/server/asyncStorage';
import { fetch } from '#platform/server/fetch';
import { getServer } from '#server/server-config';

export type PushConfig = {
  enabled: boolean;
  publicKey: string;
  subscriptionCount: number;
};

export type PushSubscriptionPayload = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export type PushSendResult = {
  sent: number;
  failed: number;
  removed: number;
};

export type ServerBankSyncRunResult = {
  trigger: 'scheduled' | 'manual';
  startedAt: string;
  finishedAt: string;
  status: 'ok' | 'partial' | 'error' | 'skipped';
  budgetsSynced: number;
  budgetsSkipped: number;
  newTransactionCount: number;
  newExpenseCount: number;
  newExpenseTotalCents: number;
  currencyCode: string;
  errors: string[];
};

export type ServerBankSyncStatus = {
  enabled: boolean;
  times: string[];
  timeZone: string;
  isRunning: boolean;
  lastExecutedSlot: string | null;
  lastRun: ServerBankSyncRunResult | null;
};

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const server = getServer();
  const token = await asyncStorage.getItem('user-token');
  if (!server || !token) {
    throw new Error('Not connected to a sync server');
  }
  const response = await fetch(server.BASE_SERVER.replace(/\/$/, '') + path, {
    method,
    headers: { 'X-ACTUAL-TOKEN': token, 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    let reason = `Request failed (${response.status})`;
    try {
      const json = (await response.json()) as { reason?: string };
      if (json?.reason) reason = json.reason;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(reason);
  }
  const json = (await response.json()) as { data: T };
  return json.data;
}

export function getPushConfig(): Promise<PushConfig> {
  return request('GET', '/push/config');
}

export function subscribePush(
  subscription: PushSubscriptionPayload,
): Promise<{ subscribed: boolean; subscriptionCount: number }> {
  return request('POST', '/push/subscribe', subscription);
}

export function unsubscribePush({
  endpoint,
}: {
  endpoint: string;
}): Promise<{ subscribed: boolean; subscriptionCount: number }> {
  return request('POST', '/push/unsubscribe', { endpoint });
}

export function sendTestPush(): Promise<PushSendResult> {
  return request('POST', '/push/test');
}

export function getServerBankSyncStatus(): Promise<ServerBankSyncStatus> {
  return request('GET', '/server-bank-sync/status');
}

export function runServerBankSync(): Promise<ServerBankSyncRunResult> {
  return request('POST', '/server-bank-sync/run');
}
