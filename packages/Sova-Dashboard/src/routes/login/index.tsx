import type { RequestHandler } from '@qwik.dev/router';
import { eq, lte, or } from 'drizzle-orm';
import { tursoDb } from '~/utils/drizzle';
import { sessions } from '@sova/drizzle-schema';

export const onGet: RequestHandler = async (requestEvent) => {
  const { url, redirect, cookie, env } = requestEvent;
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error')) {
    const state = url.searchParams.get('state');
    if (state && state === cookie.get('oauth_state')?.value) cookie.delete('oauth_state', { path: '/' });
    throw redirect(302, url.searchParams.get('error') === 'access_denied' ? '/' : '/?error=login');
  }
  if (!code) {
    const state = crypto.randomUUID();
    cookie.set('oauth_state', state, {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 300,
    });

    const oauthUrl = new URL(
      'https://discord.com/api/oauth2/authorize',
    );
    oauthUrl.searchParams.set('client_id', env.get('CLIENT_ID')!);
    oauthUrl.searchParams.set('redirect_uri', `${env.get('DOMAIN')}/login`);
    oauthUrl.searchParams.set('response_type', 'code');
    oauthUrl.searchParams.set('scope', 'identify guilds');
    oauthUrl.searchParams.set('state', state);

    throw redirect(302, oauthUrl.toString());
  }

  let stage = 'state validation';
  try {
    const state = url.searchParams.get('state');
    const expected = cookie.get('oauth_state')?.value;
    if (!state || state !== expected) {
      throw new Error('Invalid OAuth state');
    }
    cookie.delete('oauth_state', { path: '/' });

    stage = 'token exchange';
    const tokenResponseData = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: env.get('CLIENT_ID')!,
        client_secret: env.get('CLIENT_SECRET')!,
        code,
        grant_type: 'authorization_code',
        redirect_uri: `${env.get('DOMAIN')}/login`,
        scope: 'identify guilds',
      }),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    const oauthData = await tokenResponseData.json();
    if (!tokenResponseData.ok || !oauthData.access_token || !oauthData.refresh_token
      || !Number.isSafeInteger(oauthData.expires_in) || oauthData.expires_in <= 0) {
      throw new Error('OAuth token exchange failed');
    }
    stage = 'profile lookup';
    const res = await fetch('https://discord.com/api/v10/users/@me', { headers: { authorization: `${oauthData.token_type} ${oauthData.access_token}` } });
    if (!res.ok) {
      throw new Error('Failed to fetch Discord user');
    }
    const userdata = await res.json();

    stage = 'session storage';
    const db = await tursoDb(requestEvent);
    const previous = cookie.get('sessionid')?.value;
    const sessionId = crypto.randomUUID();
    const now = new Date();
    // Retire this browser's session without renewing old IDs on other devices.
    await db.batch([
      db.delete(sessions).where(or(
        lte(sessions.expiresAt, now),
        previous ? eq(sessions.sessionId, previous) : undefined,
      )),
      db.insert(sessions).values({
        sessionId,
        discordId: userdata.id,
        accessToken: oauthData.access_token,
        refreshToken: oauthData.refresh_token,
        expiresAt: new Date(now.getTime() + oauthData.expires_in * 1000),
        scope: oauthData.scope,
        pfp: userdata.avatar
          ? `https://cdn.discordapp.com/avatars/${userdata.id}/${userdata.avatar}`
          : null,
        accent: userdata.banner_color,
      }),
    ]);

    cookie.set('sessionid', sessionId, {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: oauthData.expires_in,
    });

  } catch {
    console.error(`Discord login failed during ${stage}.`);
    throw redirect(302, '/?error=login');
  }
  throw redirect(302, '/');
};
