/**
 * The API with its cookies under other names, and one address more. Browsers share cookies
 * between all ports of localhost, so without this the demo would sign the owner out of
 * localhost:8787.
 */
import { createApp } from '../../apps/api/src/app.ts';
import type { Env } from '../../apps/api/src/types/env.ts';
import { resetServer } from './seedServer';

const PREFIX = 'demo_';
/** Below /v1, because only that reaches the worker before the site's files. */
const RESET_PATH = '/v1/demo/reset';
const app = createApp();

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'POST' && new URL(request.url).pathname === RESET_PATH) {
      const { tz } = (await request.json()) as { tz: string };
      if (!env.PASSWORD_SECRET) throw new Error('PASSWORD_SECRET is missing.');
      const nowMs = Date.now();
      await resetServer({
        db: env.DB,
        passwordSecret: env.PASSWORD_SECRET,
        nowMs,
        tz,
      });
      return Response.json({ nowMs });
    }

    const headers = new Headers(request.headers);
    const cookies = (headers.get('Cookie') ?? '')
      .split('; ')
      .filter((cookie) => cookie.startsWith(PREFIX))
      .map((cookie) => cookie.slice(PREFIX.length));
    headers.set('Cookie', cookies.join('; '));

    const answer = await app.fetch(new Request(request, { headers }), env);
    const response = new Response(answer.body, answer);
    response.headers.delete('Set-Cookie');
    for (const cookie of answer.headers.getSetCookie()) {
      response.headers.append('Set-Cookie', PREFIX + cookie);
    }
    return response;
  },
};
