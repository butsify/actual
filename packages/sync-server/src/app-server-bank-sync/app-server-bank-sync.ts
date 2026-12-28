import express from 'express';

import {
  errorMiddleware,
  requestLoggerMiddleware,
  validateSessionMiddleware,
} from '#util/middlewares';

import { getServerBankSyncStatus, runServerBankSync } from './runner';

const app = express();
export { app as handlers };

app.use(express.json());
app.use(requestLoggerMiddleware);
app.use(validateSessionMiddleware);
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.get('/status', (_req, res) => {
  res.send({
    status: 'ok',
    data: getServerBankSyncStatus(),
  });
});

app.post('/run', async (req, res) => {
  const fileId =
    typeof req.body?.fileId === 'string' && req.body.fileId.trim()
      ? req.body.fileId.trim()
      : undefined;
  const result = await runServerBankSync({
    trigger: 'manual',
    notify: false,
    fileId,
  });
  res.send({ status: 'ok', data: result });
});

app.use(errorMiddleware);
