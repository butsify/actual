import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { sendCatch } from '@actual-app/core/platform/client/connection';
import type { PushConfig } from '@actual-app/core/server/auth/push';

import { SettingsRow } from './SettingsRow';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function PushNotificationSettings() {
  const { t } = useTranslation();
  const isSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const [config, setConfig] = useState<PushConfig | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(
    null,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void sendCatch('push-config').then(result => {
      if (!active) return;
      if (!result.error) {
        setConfig(result.data);
      } else {
        setErrorMessage(
          t('Failed to load push notification settings from the server.'),
        );
      }
    });

    if (isSupported) {
      void navigator.serviceWorker
        .getRegistration()
        .then(reg => reg?.pushManager.getSubscription() ?? null)
        .then(sub => {
          if (active) setSubscription(sub);
        })
        .catch(() => {
          // Ignore service worker lookup errors in restricted contexts.
        });
    }

    return () => {
      active = false;
    };
  }, [isSupported, t]);

  async function onEnable() {
    if (!config?.publicKey || !isSupported) return;
    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setErrorMessage(
          t('Notification permission was denied by the browser.'),
        );
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const sub =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.publicKey),
        }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error(t('Browser returned an incomplete push subscription.'));
      }
      const res = await sendCatch('push-subscribe', {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });
      if (res.error) {
        throw new Error(res.error.message || t('Failed to subscribe.'));
      }
      setSubscription(sub);
      setConfig(prev =>
        prev
          ? { ...prev, subscriptionCount: res.data.subscriptionCount }
          : prev,
      );
      setStatusMessage(
        t('Push notifications are now enabled for this device.'),
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t('Could not enable push notifications.'),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function onDisable() {
    if (!subscription) return;
    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe();
      const res = await sendCatch('push-unsubscribe', { endpoint });
      if (!res.error) {
        setConfig(prev =>
          prev
            ? { ...prev, subscriptionCount: res.data.subscriptionCount }
            : prev,
        );
      }
      setSubscription(null);
      setStatusMessage(t('Push notifications disabled for this device.'));
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t('Could not disable push notifications.'),
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function onTest() {
    setIsBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await sendCatch('push-test');
      if (res.error) {
        throw new Error(
          res.error.message || t('Failed to send test notification.'),
        );
      }
      setStatusMessage(
        t('Test notification sent ({{sent}} delivered, {{failed}} failed).', {
          sent: res.data.sent,
          failed: res.data.failed,
        }),
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t('Failed to send test notification.'),
      );
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <SettingsRow
      title={t('Push notifications')}
      description={t(
        'Receive browser push alerts when scheduled server bank sync imports new expenses or encounters an error.',
      )}
      control={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {subscription ? (
            <>
              <Button isDisabled={isBusy} onPress={onTest}>
                <Trans>Test push</Trans>
              </Button>
              <Button isDisabled={isBusy} onPress={onDisable}>
                <Trans>Disable</Trans>
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              isDisabled={isBusy || !isSupported || !config?.enabled}
              onPress={onEnable}
            >
              <Trans>Enable</Trans>
            </Button>
          )}
        </View>
      }
    >
      {!isSupported && (
        <Text style={{ color: theme.pageTextSubdued }}>
          <Trans>
            This browser does not support Web Push notifications. On iOS/Android
            install Actual as a PWA first.
          </Trans>
        </Text>
      )}
      {statusMessage && (
        <Text style={{ color: theme.noticeText }}>{statusMessage}</Text>
      )}
      {errorMessage && (
        <Text role="alert" style={{ color: theme.errorText }}>
          {errorMessage}
        </Text>
      )}
    </SettingsRow>
  );
}
