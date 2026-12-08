import type { RequestEventBase } from '@qwik.dev/router';

export class DiscordBotError extends Error {
  constructor(readonly status: number, readonly code?: number) {
    super(`Discord rejected the request (HTTP ${status}${code ? `, code ${code}` : ''}).`);
  }
}

export async function discordBot<T = void>(
  request: RequestEventBase,
  route: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const token = request.env.get('BOT_TOKEN');
  if (!token) throw new Error('BOT_TOKEN is not configured.');

  for (let attempt = 0; ; attempt++) {
    const result = await fetch(`https://discord.com/api/v10${route}`, {
      method,
      headers: {
        authorization: `Bot ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (result.status === 204) return undefined as T;
    const data = await result.json().catch(() => undefined);
    if (result.ok) return data as T;
    if (result.status !== 429 || attempt >= 2 || typeof data?.retry_after !== 'number'
      || data.retry_after < 0 || data.retry_after > 5) {
      throw new DiscordBotError(result.status, data?.code);
    }

    await new Promise(resolve => setTimeout(resolve, data.retry_after * 1000));
  }
}
