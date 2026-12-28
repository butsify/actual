import { createRequire } from 'node:module';

const RESULT_PREFIX = '__ACTUAL_BANK_SYNC_RESULT__:';
const require = createRequire(import.meta.url);

type WorkerTransaction = {
  id: string;
  amount: number;
  transfer_id?: string | null;
  account: string;
  is_parent?: boolean;
};

type WorkerAccount = {
  id: string;
  offbudget?: boolean;
  closed?: boolean;
};

async function main() {
  const serverURL = process.env.ACTUAL_WORKER_SERVER_URL;
  const sessionToken = process.env.ACTUAL_WORKER_SESSION_TOKEN;
  const syncId = process.env.ACTUAL_WORKER_SYNC_ID;
  const dataDir = process.env.ACTUAL_WORKER_DATA_DIR;
  const encryptionPassword =
    process.env.ACTUAL_WORKER_ENCRYPTION_PASSWORD || undefined;
  const accountId = process.env.ACTUAL_WORKER_ACCOUNT_ID || undefined;

  if (!serverURL || !sessionToken || !syncId || !dataDir) {
    throw new Error('Missing required ACTUAL_WORKER_* environment variables');
  }

  // @actual-app/api is built and copied into node_modules by sync-server.Dockerfile.
  // oxlint-disable-next-line actual/no-extraneous-dependencies
  const api = require('@actual-app/api');
  let initialized = false;

  try {
    await api.init({
      dataDir,
      serverURL,
      sessionToken,
    });
    initialized = true;

    await api.downloadBudget(
      syncId,
      encryptionPassword ? { password: encryptionPassword } : undefined,
    );

    const syncRes = await api.runBankSync(
      accountId ? { accountId } : undefined,
    );
    const newTxIds: string[] = Array.isArray(syncRes?.newTransactions)
      ? syncRes.newTransactions
      : [];

    let newExpenseCount = 0;
    let newExpenseTotalCents = 0;
    let currencyCode = 'EUR';

    if (newTxIds.length > 0) {
      const accounts: WorkerAccount[] = await api.getAccounts();
      const offBudgetIds = new Set(
        accounts.filter(a => a.offbudget).map(a => a.id),
      );

      const queryRes = await api.aqlQuery(
        api
          .q('transactions')
          .filter({ id: { $oneof: newTxIds } })
          .select(['id', 'amount', 'transfer_id', 'account', 'is_parent']),
      );
      const txs: WorkerTransaction[] = Array.isArray(queryRes?.data)
        ? queryRes.data
        : [];

      for (const tx of txs) {
        if (
          !tx.is_parent &&
          !tx.transfer_id &&
          typeof tx.amount === 'number' &&
          tx.amount < 0 &&
          !offBudgetIds.has(tx.account)
        ) {
          newExpenseCount += 1;
          newExpenseTotalCents += Math.abs(tx.amount);
        }
      }

      try {
        const prefs = await api.internal?.send('get-prefs');
        if (
          prefs &&
          typeof prefs.defaultCurrencyCode === 'string' &&
          prefs.defaultCurrencyCode.trim()
        ) {
          currencyCode = prefs.defaultCurrencyCode.trim().toUpperCase();
        }
      } catch {
        // Default to EUR if prefs lookup fails.
      }
    }

    await api.sync();

    process.stdout.write(
      `${RESULT_PREFIX}${JSON.stringify({
        newTransactionCount: newTxIds.length,
        newExpenseCount,
        newExpenseTotalCents,
        currencyCode,
      })}\n`,
    );
  } finally {
    if (initialized) {
      try {
        await api.shutdown();
      } catch {
        // Ignore shutdown errors after sync completion.
      }
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  });
