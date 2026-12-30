import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { getAccountDb } from '#account-db';
import { sendPushNotification } from '#app-push/subscriptions';
import { config } from '#load-config';
import { atomicWriteFile } from '#util/atomic-write';

import {
  formatExpenseNotification,
  getDueScheduleSlot,
  parseScheduleTimes,
} from './scheduler';

const RESULT_PREFIX = '__ACTUAL_BANK_SYNC_RESULT__:';
const CHECK_INTERVAL_MS = 30 * 1000;
const WORKER_TIMEOUT_MS = 5 * 60 * 1000;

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

type PersistedState = {
  lastExecutedSlot: string | null;
  lastRun: ServerBankSyncRunResult | null;
};

type BudgetRow = {
  id: string;
  group_id: string;
  name: string | null;
  owner: string | null;
  encrypt_keyid: string | null;
};

type WorkerOutput = {
  newTransactionCount: number;
  newExpenseCount: number;
  newExpenseTotalCents: number;
  currencyCode: string;
};

let isRunning = false;
let schedulerTimer: NodeJS.Timeout | null = null;
let serverUrl = 'http://127.0.0.1:5006';
let allowSelfSignedHttps = false;

function statePath(): string {
  return path.join(config.get('dataDir'), 'server-bank-sync-state.json');
}

function readState(): PersistedState {
  const filePath = statePath();
  if (!fs.existsSync(filePath)) {
    return { lastExecutedSlot: null, lastRun: null };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, 'utf-8'),
    ) as Partial<PersistedState>;
    return {
      lastExecutedSlot:
        typeof parsed.lastExecutedSlot === 'string'
          ? parsed.lastExecutedSlot
          : null,
      lastRun: parsed.lastRun ?? null,
    };
  } catch {
    return { lastExecutedSlot: null, lastRun: null };
  }
}

async function writeState(state: PersistedState): Promise<void> {
  fs.mkdirSync(config.get('dataDir'), { recursive: true });
  await atomicWriteFile(statePath(), JSON.stringify(state, null, 2));
}

function getConfiguredBudgetIds(): Set<string> {
  const raw = String(config.get('bankSync.budgetIds') || '');
  return new Set(
    raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );
}

export function resolveWorkerPath(
  projectRoot: string = config.get('projectRoot'),
): string {
  const candidates = [
    // Flattened layout used by packages/sync-server/docker/ubuntu.Dockerfile
    path.resolve(projectRoot, 'scripts', 'bank-sync-worker.js'),
    // Nested layout used by sync-server.Dockerfile and local builds
    path.resolve(projectRoot, 'build', 'scripts', 'bank-sync-worker.js'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

function getSessionUserId(preferredOwnerId: string | null): string | null {
  const db = getAccountDb();
  if (preferredOwnerId) {
    const owner = db.first(
      'SELECT id FROM users WHERE id = ? AND enabled = 1',
      [preferredOwnerId],
    );
    if (owner?.id) {
      return owner.id;
    }
  }
  const fallback = db.first('SELECT id FROM users WHERE enabled = 1 LIMIT 1');
  return fallback?.id ?? null;
}

function runWorkerProcess(args: {
  syncId: string;
  sessionToken: string;
  encryptionPassword?: string;
}): Promise<WorkerOutput> {
  return new Promise((resolve, reject) => {
    const workerScript = resolveWorkerPath();
    if (!fs.existsSync(workerScript)) {
      reject(new Error(`Bank sync worker not found: ${workerScript}`));
      return;
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'actual-banksync-'));
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ACTUAL_WORKER_SERVER_URL: serverUrl,
      ACTUAL_WORKER_SESSION_TOKEN: args.sessionToken,
      ACTUAL_WORKER_SYNC_ID: args.syncId,
      ACTUAL_WORKER_DATA_DIR: tempDir,
      ...(args.encryptionPassword
        ? { ACTUAL_WORKER_ENCRYPTION_PASSWORD: args.encryptionPassword }
        : {}),
      ...(allowSelfSignedHttps ? { NODE_TLS_REJECT_UNAUTHORIZED: '0' } : {}),
    };

    const child = spawn(process.execPath, [workerScript], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGTERM');
        fs.rmSync(tempDir, { recursive: true, force: true });
        reject(new Error('Bank sync worker timed out'));
      }
    }, WORKER_TIMEOUT_MS);

    child.stdout.on('data', chunk => {
      stdout += String(chunk);
    });
    child.stderr.on('data', chunk => {
      stderr += String(chunk);
    });
    child.on('error', err => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        fs.rmSync(tempDir, { recursive: true, force: true });
        reject(err);
      }
    });
    child.on('close', code => {
      clearTimeout(timer);
      fs.rmSync(tempDir, { recursive: true, force: true });
      if (settled) return;
      settled = true;

      if (code !== 0) {
        reject(
          new Error(
            stderr.trim() || `Bank sync worker exited with code ${code}`,
          ),
        );
        return;
      }

      const line = stdout.split(/\r?\n/).find(l => l.startsWith(RESULT_PREFIX));
      if (!line) {
        reject(new Error('Bank sync worker did not return a result payload'));
        return;
      }

      try {
        const parsed = JSON.parse(
          line.slice(RESULT_PREFIX.length),
        ) as WorkerOutput;
        resolve(parsed);
      } catch {
        reject(new Error('Failed to parse bank sync worker result'));
      }
    });
  });
}

export function getServerBankSyncStatus() {
  const state = readState();
  return {
    enabled: Boolean(config.get('bankSync.enabled')),
    times: parseScheduleTimes(config.get('bankSync.schedule')),
    timeZone: String(config.get('bankSync.timezone') || 'Europe/Berlin'),
    isRunning,
    lastExecutedSlot: state.lastExecutedSlot,
    lastRun: state.lastRun,
  };
}

export async function runServerBankSync(options: {
  trigger: 'scheduled' | 'manual';
  notify?: boolean;
  fileId?: string;
  slotKey?: string;
}): Promise<ServerBankSyncRunResult> {
  const startedAt = new Date().toISOString();
  if (isRunning) {
    return {
      trigger: options.trigger,
      startedAt,
      finishedAt: new Date().toISOString(),
      status: 'skipped',
      budgetsSynced: 0,
      budgetsSkipped: 0,
      newTransactionCount: 0,
      newExpenseCount: 0,
      newExpenseTotalCents: 0,
      currencyCode: 'EUR',
      errors: ['Server bank sync is already running'],
    };
  }

  isRunning = true;
  const db = getAccountDb();
  const state = readState();
  if (options.slotKey) {
    state.lastExecutedSlot = options.slotKey;
    await writeState(state);
  }

  let budgetsSynced = 0;
  let budgetsSkipped = 0;
  let newTransactionCount = 0;
  let newExpenseCount = 0;
  let newExpenseTotalCents = 0;
  let currencyCode = 'EUR';
  const errors: string[] = [];

  try {
    const allFiles = db.all(
      'SELECT id, group_id, name, owner, encrypt_keyid FROM files WHERE deleted = 0 AND group_id IS NOT NULL',
    ) as BudgetRow[];

    const configuredIds = getConfiguredBudgetIds();
    const targetFiles = allFiles.filter(file => {
      if (options.fileId) {
        return file.id === options.fileId || file.group_id === options.fileId;
      }
      if (configuredIds.size > 0) {
        return configuredIds.has(file.id) || configuredIds.has(file.group_id);
      }
      return true;
    });

    const encryptionPassword = String(
      config.get('bankSync.encryptionPassword') || '',
    );

    for (const file of targetFiles) {
      if (file.encrypt_keyid && !encryptionPassword) {
        budgetsSkipped += 1;
        console.warn(
          `[server-bank-sync] Skipping encrypted budget "${file.name || file.id}" (ACTUAL_BANK_SYNC_ENCRYPTION_PASSWORD not set).`,
        );
        continue;
      }

      const userId = getSessionUserId(file.owner);
      if (!userId) {
        budgetsSkipped += 1;
        errors.push(`No active user found for budget ${file.name || file.id}`);
        continue;
      }

      const token = `srv-bs-${randomUUID()}`;
      const expiresAt = Math.floor(Date.now() / 1000) + 10 * 60;
      db.mutate(
        'INSERT INTO sessions (token, expires_at, user_id, auth_method) VALUES (?, ?, ?, ?)',
        [token, expiresAt, userId, 'password'],
      );

      try {
        const res = await runWorkerProcess({
          syncId: file.group_id,
          sessionToken: token,
          encryptionPassword: file.encrypt_keyid
            ? encryptionPassword
            : undefined,
        });
        budgetsSynced += 1;
        newTransactionCount += res.newTransactionCount;
        newExpenseCount += res.newExpenseCount;
        newExpenseTotalCents += res.newExpenseTotalCents;
        if (res.currencyCode) {
          currencyCode = res.currencyCode;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`${file.name || file.id}: ${message}`);
        console.error(
          `[server-bank-sync] Failed for budget "${file.name || file.id}":`,
          message,
        );
      } finally {
        try {
          db.mutate('DELETE FROM sessions WHERE token = ?', [token]);
        } catch {
          // Ignore cleanup errors.
        }
      }
    }
  } finally {
    isRunning = false;
  }

  const status: ServerBankSyncRunResult['status'] =
    errors.length === 0
      ? budgetsSynced > 0
        ? 'ok'
        : 'skipped'
      : budgetsSynced > 0
        ? 'partial'
        : 'error';

  const result: ServerBankSyncRunResult = {
    trigger: options.trigger,
    startedAt,
    finishedAt: new Date().toISOString(),
    status,
    budgetsSynced,
    budgetsSkipped,
    newTransactionCount,
    newExpenseCount,
    newExpenseTotalCents,
    currencyCode,
    errors,
  };

  state.lastRun = result;
  await writeState(state);

  if (options.notify) {
    if (newExpenseCount > 0) {
      await sendPushNotification({
        title: 'Actual',
        body: formatExpenseNotification(
          newExpenseCount,
          newExpenseTotalCents,
          currencyCode,
        ),
        url: '/accounts',
        tag: 'actual-bank-sync-expenses',
      });
    } else if (errors.length > 0) {
      await sendPushNotification({
        title: 'Actual',
        body: 'Bank-Sync fehlgeschlagen – bitte Bankverbindung in Actual prüfen.',
        url: '/bank-sync',
        tag: 'actual-bank-sync-error',
      });
    }
  }

  return result;
}

export function startServerBankSyncScheduler(
  port: number,
  useHttps: boolean,
): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  serverUrl = `${useHttps ? 'https' : 'http'}://127.0.0.1:${port}`;
  allowSelfSignedHttps = useHttps;

  if (!config.get('bankSync.enabled')) {
    console.log('[server-bank-sync] Scheduler disabled by configuration.');
    return;
  }

  const times = parseScheduleTimes(config.get('bankSync.schedule'));
  const timeZone = String(config.get('bankSync.timezone') || 'Europe/Berlin');
  console.log(
    `[server-bank-sync] Scheduler enabled: ${times.join(', ')} (${timeZone})`,
  );

  const check = () => {
    if (isRunning) return;
    const state = readState();
    const dueSlot = getDueScheduleSlot(
      new Date(),
      times,
      timeZone,
      state.lastExecutedSlot,
    );
    if (!dueSlot) return;

    console.log(`[server-bank-sync] Running scheduled slot ${dueSlot}`);
    void runServerBankSync({
      trigger: 'scheduled',
      notify: true,
      slotKey: dueSlot,
    }).catch(err => {
      console.error('[server-bank-sync] Unhandled scheduler error:', err);
    });
  };

  schedulerTimer = setInterval(check, CHECK_INTERVAL_MS);
  schedulerTimer.unref();
}
