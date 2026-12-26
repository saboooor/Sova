import type { RequestEventBase } from '@qwik.dev/router';

export class DiscordBotError extends Error {
  constructor(readonly status: number, readonly code?: number, readonly userAuth = false) {
    super(`Discord rejected the request (HTTP ${status}${code ? `, code ${code}` : ''}).`);
  }
}

export async function discordBot<T = void>(
  request: RequestEventBase,
  route: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  return discordRequest<T>(request, `https://discord.com/api/v10${route}`, { method, body });
}

export async function discordRequest<T>(
  request: RequestEventBase,
  url: string,
  { method = 'GET', body, accessToken }: { method?: string; body?: unknown; accessToken?: string },
): Promise<T> {
  const userAuth = accessToken !== undefined;
  const token = accessToken ?? request.env.get('BOT_TOKEN');
  if (!token) throw new DiscordBotError(userAuth ? 401 : 503, undefined, userAuth);

  for (let attempt = 0; ; attempt++) {
    const result = await fetch(url, {
      method,
      headers: {
        authorization: `${userAuth ? 'Bearer' : 'Bot'} ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => { throw new DiscordBotError(503); });
    if (result.status === 204 && method !== 'GET') return undefined as T;
    const data = await result.json().catch(() => undefined);
    if (result.ok) {
      if (!data || typeof data !== 'object' || typeof data.code === 'number' || 'retry_after' in data) {
        throw new DiscordBotError(502);
      }
      return data as T;
    }
    if (result.status !== 429 || attempt >= 2 || typeof data?.retry_after !== 'number'
      || data.retry_after < 0 || data.retry_after > 5) {
      throw new DiscordBotError(result.status, data?.code, userAuth);
    }

    await new Promise(resolve => setTimeout(resolve, data.retry_after * 1000));
  }
}
