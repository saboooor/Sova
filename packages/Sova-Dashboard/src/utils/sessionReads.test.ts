import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createClient, type Client } from '@libsql/client';
import type { RequestEventBase } from '@qwik.dev/router';
import { getSessionFn } from './auth';

let directory: string;
let url: string;
let db: Client;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sova-session-reads-'));
  url = `file:${join(directory, 'sessions.db')}`;
  db = createClient({ url });
  const migration = new URL('../../../DrizzleSchema/src/migrations/0002_freezing_dormammu.sql', import.meta.url);
  await db.execute(await readFile(migration, 'utf8'));
  for (const id of ['first', 'other', 'revoke']) {
    await db.execute({
      sql: 'INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)',
      args: [id, id, 'access', 'refresh', Math.floor(Date.now() / 1000) + 3600, 'identify'],
    });
  }
});
after(async () => {
  db.close();
  await rm(directory, { recursive: true, force: true });
});

function request(id: string) {
  const state = { id, connections: 0, fail: false };
  const event = {
    sharedMap: new Map(),
    cookie: { get: () => state.id ? { value: state.id } : undefined },
    env: { get(key: string) {
      if (key !== 'PRIVATE_TURSO_DATABASE_URL') return;
      state.connections++;
      if (state.fail) throw new Error('Unavailable');
      return url;
    } },
  } as unknown as RequestEventBase;
  return { state, event };
}

test('concurrent loaders and subsequent reads share one lookup within a request', async () => {
  const { state, event } = request('first');
  const sessions = await Promise.all(Array.from({ length: 10 }, () => getSessionFn(event)));
  assert.ok(sessions.every(result => result?.sessionId === 'first'));
  assert.equal((await getSessionFn(event))?.sessionId, 'first');
  assert.equal(state.connections, 1);
});

test('different cookies and requests never reuse the previous identity', async () => {
  const { state, event } = request('revoke');
  assert.equal((await getSessionFn(event))?.sessionId, 'revoke');
  await db.execute({ sql: 'DELETE FROM sessions WHERE session_id = ?', args: ['revoke'] });
  assert.equal(await getSessionFn(request('revoke').event), null);
  state.id = 'other';
  assert.equal((await getSessionFn(event))?.sessionId, 'other');
  state.id = '';
  assert.equal(await getSessionFn(event), null);
  assert.equal(state.connections, 2);
});

test('a failed lookup can be retried and a missing session is read only once', async () => {
  const { state, event } = request('missing');
  state.fail = true;
  await assert.rejects(getSessionFn(event), /Unavailable/);
  state.fail = false;
  assert.equal(await getSessionFn(event), null);
  assert.equal(await getSessionFn(event), null);
  assert.equal(state.connections, 2);
});
