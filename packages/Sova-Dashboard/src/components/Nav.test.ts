import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

const workerPath = new URL('../../dist/_worker.js', import.meta.url);
const database = 'https://session.invalid';

// A local libSQL response for the dashboard's session loader.
function sessionResponse() {
  const cols = ['session_id', 'discord_id', 'access_token', 'refresh_token', 'expires_at', 'scope', 'pfp', 'accent'];
  const row = ['session', 'member', 'access', 'refresh', Math.floor(Date.now() / 1000) + 3600, 'identify', null, null];
  const result = {
    cols: cols.map(name => ({ name })),
    rows: [row.map(value => value === null ? { type: 'null' } : {
      type: typeof value === 'number' ? 'integer' : 'text', value: String(value),
    })],
    affected_row_count: 0, last_insert_rowid: null,
  };
  return Response.json({ baton: null, base_url: null, results: [
    { type: 'ok', response: { type: 'execute', result } },
    { type: 'ok', response: { type: 'close' } },
  ] });
}

async function mobileLinks(signedIn: boolean) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const fetch = globalThis.fetch;
  const cache = { match: async () => undefined, put: async () => {} };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { open: async () => cache } });
  globalThis.fetch = async (input) => {
    assert.ok(signedIn);
    assert.equal(new URL(input instanceof Request ? input.url : String(input)).origin, database);
    return sessionResponse();
  };
  try {
    const worker = (await import(workerPath.href)).default;
    const response: Response = await worker.fetch(
      new Request('https://sova.fyi/', signedIn ? { headers: { cookie: 'sessionid=session' } } : {}),
      { PRIVATE_TURSO_DATABASE_URL: database, PRIVATE_TURSO_AUTH_TOKEN: 'local' },
      { waitUntil() {}, passThroughOnException() {} },
    );
    assert.equal(response.status, 200);
    const html = await response.text();
    const trigger = html.match(/<button\b[^>]*aria-label="Navigation Menu"[^>]*>/)?.[0];
    assert.ok(trigger);
    assert.match(trigger, /aria-expanded="false"/);
    const panelId = trigger.match(/aria-controls="([^"]+)"/)?.[1];
    assert.ok(panelId);
    // The mobile slot is a permanent bottom bar. Keep the links inside the controlled panel,
    // after its trigger so Tab from the open button reaches the first link.
    assert.ok(html.indexOf(trigger) < html.indexOf(`id="${panelId}"`));
    const panel = html.split(`id="${panelId}"`)[1]?.split('</div>')[0];
    assert.ok(panel);
    assert.match(panel, /^[^>]*\binert\b/);
    return [...panel.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)].map(([tag, href]) => {
      assert.doesNotMatch(tag, /\bhidden\b/);
      return href;
    });
  }
  finally {
    globalThis.fetch = fetch;
    if (original) Object.defineProperty(globalThis, 'caches', original);
    else Reflect.deleteProperty(globalThis, 'caches');
  }
}

const options = { skip: !existsSync(workerPath) && 'Build the dashboard first' };
const social = ['https://github.com/saboooor/Sova', '/discord'];

test('guests can sign in and invite Sova from the mobile menu', options, async () => {
  assert.deepEqual(await mobileLinks(false), ['/login', '/invite', ...social]);
});

test('signed-in members have dashboard and logout links in the mobile menu', options, async () => {
  assert.deepEqual(await mobileLinks(true), ['/dashboard', '/invite', '/logout', ...social]);
});
