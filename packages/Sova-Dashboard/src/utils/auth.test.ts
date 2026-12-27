import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import type { RequestEvent } from '@qwik.dev/router';
import { onGet as login } from '../routes/login';
import { onGet as logout } from '../routes/logout';
import { getSessionFn } from './auth';

function browser(database: string) {
  const cookies = new Map<string, string>();
  const request = {
    url: new URL('https://sova.test/login?code=code&state=state'),
    env: { get: (key: string) => key === 'PRIVATE_TURSO_DATABASE_URL' ? database : 'test' },
    cookie: {
      get: (key: string) => cookies.has(key) ? { value: cookies.get(key) } : undefined,
      set: (key: string, value: string) => cookies.set(key, value),
      delete: (key: string) => cookies.delete(key),
    },
    redirect: (status: number, location: string) => new Error(`${status} ${location}`),
  } as unknown as RequestEvent;
  return {
    cookies,
    request,
    async signIn() {
      cookies.set('oauth_state', 'state');
      await assert.rejects(async () => login(request), /^Error: 302 \/$/);
      return cookies.get('sessionid')!;
    },
  };
}

test('sign-ins rotate IDs independently and logout removes even expired sessions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sova-sessions-'));
  const url = `file:${join(directory, 'sessions.db')}`;
  const db = createClient({ url });
  const originalFetch = globalThis.fetch;
  try {
    const migration = new URL('../../../DrizzleSchema/src/migrations/0002_freezing_dormammu.sql', import.meta.url);
    await db.execute(await readFile(migration, 'utf8'));
    globalThis.fetch = async input => Response.json(String(input).endsWith('/token')
      ? { token_type: 'Bearer', access_token: 'token', refresh_token: 'refresh', scope: 'identify guilds', expires_in: 3600 }
      : { id: '123456789012345678', avatar: 'avatar' });

    const a = browser(url);
    const b = browser(url);
    const first = await a.signIn();
    const second = await b.signIn();
    assert.notEqual(first, second);
    const rotated = await a.signIn();
    assert.notEqual(rotated, first);
    assert.equal((await getSessionFn(b.request))?.sessionId, second);
    a.cookies.set('sessionid', first);
    assert.equal(await getSessionFn(a.request), null);
    a.cookies.set('sessionid', rotated);

    await db.execute({ sql: 'UPDATE sessions SET expires_at = 0 WHERE session_id = ?', args: [rotated] });
    assert.equal(await getSessionFn(a.request), null);
    await assert.rejects(async () => logout(a.request), /^Error: 302 \/$/);
    assert.equal(a.cookies.has('sessionid'), false);
    const remaining = await db.execute('SELECT session_id FROM sessions');
    assert.deepEqual(remaining.rows.map(row => row.session_id), [second]);
  }
  finally {
    globalThis.fetch = originalFetch;
    db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('declining authorization clears pending state and ends the login flow', async () => {
  const { request, cookies } = browser('file::memory:');
  cookies.set('oauth_state', 'state');
  request.url.search = '?error=access_denied&state=state';
  await assert.rejects(async () => login(request), /^Error: 302 \/$/);
  assert.equal(cookies.has('oauth_state'), false);
  assert.equal(cookies.has('sessionid'), false);
});

test('declining an older sign-in cannot cancel the latest attempt', async () => {
  const { request, cookies } = browser('file::memory:');
  cookies.set('oauth_state', 'latest');
  for (const query of ['?error=access_denied&state=older', '?error=access_denied']) {
    request.url.search = query;
    await assert.rejects(async () => login(request), /^Error: 302 \/$/);
    assert.equal(cookies.get('oauth_state'), 'latest');
  }
});
