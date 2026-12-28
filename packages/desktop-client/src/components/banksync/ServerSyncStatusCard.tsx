import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { Paragraph } from '@actual-app/components/paragraph';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { sendCatch } from '@actual-app/core/platform/client/connection';
import type { ServerBankSyncStatus } from '@actual-app/core/server/auth/push';

import { useSyncAndDownloadMutation } from '#accounts';
import { Link } from '#components/common/Link';
import { useSelector } from '#redux';

export function ServerSyncStatusCard({
  hasLinkedAccounts,
}: {
  hasLinkedAccounts: boolean;
}) {
  const { t } = useTranslation();
  const syncAndDownload = useSyncAndDownloadMutation();
  const syncingAccountIds = useSelector(state => state.account.accountsSyncing);
  const [status, setStatus] = useState<ServerBankSyncStatus | null>(null);
  const isSyncing = syncAndDownload.isPending || syncingAccountIds.length > 0;

  useEffect(() => {
    let active = true;
    void sendCatch('server-bank-sync-status').then(result => {
      if (active && !result.error) {
        setStatus(result.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const lastRun = status?.lastRun;
  const lastRunText = lastRun
    ? new Date(lastRun.finishedAt).toLocaleString(undefined, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <View
      style={{
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: 8,
        padding: spacing.lg,
        backgroundColor: theme.tableBackground,
        gap: spacing.md,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: spacing.sm,
        }}
      >
        <View style={{ gap: spacing.xs, flex: 1, minWidth: 200 }}>
          <Text style={{ ...styles.mediumText, fontWeight: 600 }}>
            <Trans>Bank sync</Trans>
          </Text>
          <Paragraph
            style={{ fontSize: 14, color: theme.pageTextSubdued, margin: 0 }}
          >
            {status?.enabled ? (
              <Trans>
                Scheduled server sync runs daily at{' '}
                {{ times: status.times.join(', ') }} (
                {{ timeZone: status.timeZone }}). Pull-to-refresh only syncs
                your budget data to save bank requests.
              </Trans>
            ) : (
              <Trans>
                Pull-to-refresh only syncs your budget data to save bank
                requests. Use the button below to fetch new bank transactions.
              </Trans>
            )}
          </Paragraph>
        </View>

        <Button
          variant="primary"
          isDisabled={!hasLinkedAccounts || isSyncing}
          onPress={() => syncAndDownload.mutate({})}
          style={{ flexShrink: 0, gap: spacing.xs }}
        >
          {isSyncing && <AnimatedLoading width={14} height={14} />}
          {isSyncing ? (
            <Trans>Syncing…</Trans>
          ) : (
            <Trans>Sync all accounts</Trans>
          )}
        </Button>
      </View>

      {lastRun && lastRunText && (
        <Text
          style={{
            fontSize: 13,
            color:
              lastRun.status === 'error' || lastRun.status === 'partial'
                ? theme.errorText
                : theme.pageTextSubdued,
          }}
        >
          {lastRun.status === 'error' || lastRun.status === 'partial'
            ? t('Last server sync ({{time}}): {{error}}', {
                time: lastRunText,
                error: lastRun.errors[0] || t('Failed'),
              })
            : t(
                'Last server sync ({{time}}): {{count}} new transactions ({{expenses}} expenses)',
                {
                  time: lastRunText,
                  count: lastRun.newTransactionCount,
                  expenses: lastRun.newExpenseCount,
                },
              )}
        </Text>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Link variant="internal" to="/settings">
          <Trans>Push notification settings →</Trans>
        </Link>
      </View>
    </View>
  );
}
