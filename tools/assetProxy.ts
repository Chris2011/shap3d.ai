/**
 * Fetches files for plugins from servers that send no CORS headers (dev and preview server only).
 *
 *   GET /__asset_proxy?url=<https://…>  → the file, as the server sends it
 *
 * Only for the servers listed below – an open proxy would let the browser reach anything this computer can – and
 * only same-origin requests from the app itself (requestGuard). Redirects are followed only within the list, files
 * are capped in size. Plugins use it through context.net.fetch, which tries the server directly first.
 */
import type { ServerResponse } from 'node:http';
import type { Plugin, Connect } from 'vite';
import { refusal } from './requestGuard.ts';

/** the servers plugins may fetch from this way */
const ALLOWED_HOSTS = new Set([
  // MakeHuman's community assets (humans plugin): the index and the files of clothes, skins, poses …
  'www.makehumancommunity.org',
  'makehumancommunity.org',
  'files.makehumancommunity.org',
  'static.makehumancommunity.org',
]);
const MAX_BYTES = 200 * 1024 * 1024;
const MAX_REDIRECTS = 5;

export const isAllowedAssetUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && ALLOWED_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
};

const relay = async (req: Connect.IncomingMessage, res: ServerResponse) => {
  const fail = (status: number, message: string) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(message);
  };
  const refused = refusal(req);
  if (refused || req.headers['sec-fetch-site'] === 'none') {
    return fail(403, refused ?? 'not from the app');
  }
  if (req.method !== 'GET') {
    return fail(405, 'GET only');
  }
  let url = new URL(req.url ?? '', 'http://local').searchParams.get('url') ?? '';
  try {
    for (let hop = 0; ; hop++) {
      if (!isAllowedAssetUrl(url)) {
        return fail(403, 'server not allowed');
      }
      const upstream = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': 'Shap3D.ai asset proxy' } });
      const location = upstream.headers.get('location');
      if (upstream.status >= 300 && upstream.status < 400 && location && hop < MAX_REDIRECTS) {
        url = new URL(location, url).toString();
        continue;
      }
      const length = Number(upstream.headers.get('content-length') ?? 0);
      if (length > MAX_BYTES) {
        return fail(413, 'file too large');
      }
      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.length > MAX_BYTES) {
        return fail(413, 'file too large');
      }
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
      return;
    }
  } catch (error) {
    return fail(502, `upstream failed: ${(error as Error).message}`);
  }
};

/** the endpoint – a failure goes to the next handler instead of being lost */
const handler: Connect.NextHandleFunction = (req, res, next) => {
  relay(req, res).catch(next);
};

export function assetProxy(): Plugin {
  return {
    name: 'asset-proxy',
    configureServer(server) {
      server.middlewares.use('/__asset_proxy', handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/__asset_proxy', handler);
    },
  };
}
