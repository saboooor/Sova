import type { Client } from 'discord.js';
import express from 'express';
import bodyParser from 'body-parser';
import addVote from '~/util/misc/addVote';

export function createVoteApp(client: Client, authorization: string | undefined) {
  const app = express();
  app.post('/', (req, res, next) => {
    if (!authorization?.trim() || req.headers.authorization !== authorization) {
      res.sendStatus(401);
      return;
    }
    next();
  }, bodyParser.json(), async (req, res) => {
    const userId = req.body?.id ?? req.body?.user;
    if (typeof userId !== 'string' || !/^\d{17,20}$/.test(userId)) {
      res.sendStatus(400);
      return;
    }

    try {
      await addVote(userId, client);
      res.json({ message: 'pog' });
    }
    catch (err) {
      logger.warn(err);
      res.sendStatus(503);
    }
  });
  return app;
}

export default (client: Client) => {
  const { WEBHOOK_PORT, VOTE_AUTH } = process.env;
  if (!WEBHOOK_PORT) return logger.info('Skipped webhook server loading!');
  if (!VOTE_AUTH?.trim()) return logger.warn('Vote webhook disabled because VOTE_AUTH is missing.');
  const app = createVoteApp(client, VOTE_AUTH);
  app.listen(WEBHOOK_PORT, () => logger.info(`Webhook server loaded on port ${WEBHOOK_PORT}`));
};
