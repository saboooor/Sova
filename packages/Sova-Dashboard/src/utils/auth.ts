import { RequestEventBase } from '@qwik.dev/router';
import { tursoDb } from './drizzle';
import { sessions } from '@sova/drizzle-schema';
import { eq } from 'drizzle-orm';

export async function getSessionFn(requestEvent: RequestEventBase) {
  const { cookie } = requestEvent;
  const sid = cookie.get('sessionid')?.value;
  if (!sid) return null;

  // The layout and page loaders run concurrently and share this request's map.
  const key = 'sova.session';
  const cache = requestEvent.sharedMap;
  const cached: { sid: string; result: ReturnType<typeof readSession> } | undefined = cache?.get(key);
  if (cached?.sid === sid) return cached.result;

  const entry = { sid, result: readSession(requestEvent, sid) };
  cache?.set(key, entry);
  try {
    return await entry.result;
  }
  catch (err) {
    if (cache?.get(key) === entry) cache.delete(key);
    throw err;
  }
}

async function readSession(requestEvent: RequestEventBase, sid: string) {
  const db = await tursoDb(requestEvent);
  const session = await db.select()
    .from(sessions)
    .where(
      eq(sessions.sessionId, sid),
    )
    .get();

  if (!session) {
    return null;
  }

  // optional: check expiry
  if (session.expiresAt && new Date(session.expiresAt) < new Date()) {
    return null;
  }

  return session;
};
