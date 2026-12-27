import type { RequestEventBase } from '@qwik.dev/router';
import { tursoDb } from './drizzle';
import { sessions } from '@sova/drizzle-schema';
import { and, eq, gt } from 'drizzle-orm';

export async function getSessionFn(requestEvent: RequestEventBase) {
  const sid = requestEvent.cookie.get('sessionid')?.value;
  if (!sid) return null;

  const db = await tursoDb(requestEvent);
  const session = await db.select().from(sessions)
    .where(and(eq(sessions.sessionId, sid), gt(sessions.expiresAt, new Date())))
    .get();
  return session ?? null;
}
