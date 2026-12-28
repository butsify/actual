import express from 'express';

import { config } from '#load-config';
import {
  errorMiddleware,
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from '#util/middlewares';

import {
  readSubscriptions,
  removeSubscription,
  sendPushNotification,
  upsertSubscription,
  validateSubscriptionInput,
} from './subscriptions';
import { getOrCreateVapidKeys } from './vapid';

const app = express();
export { app as handlers };

app.use(express.json());
app.use(requestLoggerMiddleware);
app.use(validateSessionMiddleware);
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/config', async (_req, res) => {
  const keys = await getOrCreateVapidKeys(config.get('dataDir'), {
    publicKey: config.get('push.vapidPublicKey'),
    privateKey: config.get('push.vapidPrivateKey'),
  });
  const userId = String(res.locals.user_id ?? '');
  const subscriptionCount = readSubscriptions().filter(
    item => item.userId === userId,
  ).length;
  res.send({
    status: 'ok',
    data: {
      enabled: true,
      publicKey: keys.publicKey,
      subscriptionCount,
    },
  });
});

app.post('/subscribe', async (req, res) => {
  let input;
  try {
    input = validateSubscriptionInput(req.body);
  } catch (err) {
    res.status(400).send({
      status: 'error',
      reason: err instanceof Error ? err.message : 'invalid-subscription',
    });
    return;
  }
  const userId = String(res.locals.user_id ?? '');
  const subscriptionCount = await upsertSubscription(userId, input);
  res.send({
    status: 'ok',
    data: { subscribed: true, subscriptionCount },
  });
});

app.post('/unsubscribe', async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string' || !endpoint) {
    res.status(400).send({ status: 'error', reason: 'invalid-endpoint' });
    return;
  }
  const userId = String(res.locals.user_id ?? '');
  const subscriptionCount = await removeSubscription(userId, endpoint);
  res.send({
    status: 'ok',
    data: { subscribed: false, subscriptionCount },
  });
});

app.post('/test', async (_req, res) => {
  const userId = String(res.locals.user_id ?? '');
  const result = await sendPushNotification(
    {
      title: 'Actual',
      body: 'Push-Benachrichtigungen sind aktiv!',
      url: '/bank-sync',
      tag: 'actual-push-test',
    },
    { userId },
  );
  res.send({ status: 'ok', data: result });
});

app.use(errorMiddleware);
