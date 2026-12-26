import type { RequestHandler } from '@qwik.dev/router';
import { eq } from 'drizzle-orm';
import { tursoDb } from '~/utils/drizzle';
import { sessions } from '@sova/drizzle-schema';

export const onGet: RequestHandler = async (requestEvent) => {
  const { redirect, cookie } = requestEvent;
  const sessionId = cookie.get('sessionid')?.value;
  cookie.delete('sessionid', { path: '/' });

  if (sessionId) {
    const db = await tursoDb(requestEvent);
    await db.delete(sessions).where(eq(sessions.sessionId, sessionId));
  }
  throw redirect(302, '/');
};
