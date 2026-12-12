import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { Readable } from 'node:stream';
import { convertBridge } from './tools/convertBridge.ts';
import { assetProxy } from './tools/assetProxy.ts';
import { remoteApi } from './src/plugins/builtin/remote/server/index.ts';
import { refusal } from './tools/requestGuard.ts';
import { CONTENT_SECURITY_POLICY } from './tools/contentSecurityPolicy.ts';

/**
 * Dev-only proxy for AI providers that don't send CORS headers (e.g. LM Studio without CORS,
 * custom servers). The browser sends the real URL in "x-ai-target"; only same-origin requests
 * from the app itself are forwarded.
 */
function aiProxy(): Plugin {
  return {
    name: 'ai-proxy',
    configureServer(server) {
      server.middlewares.use('/__ai_proxy', async (req, res) => {
        try {
          const target = String(req.headers['x-ai-target'] ?? '');
          if (!/^https?:\/\//i.test(target) || refusal(req) || req.headers['sec-fetch-site'] === 'none') {
            res.statusCode = 400;
            res.end('invalid proxy request');
            return;
          }
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v !== 'string') continue;
            if (['host', 'origin', 'referer', 'connection', 'content-length', 'x-ai-target', 'cookie'].includes(k) || k.startsWith('sec-'))
              continue;
            headers[k] = v;
          }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          // Cancelling in the app must cancel upstream too (otherwise Ollama keeps pulling).
          const abort = new AbortController();
          res.on('close', () => abort.abort());
          const upstream = await fetch(target, {
            method: req.method,
            headers,
            signal: abort.signal,
            body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(chunks),
          });
          res.statusCode = upstream.status;
          upstream.headers.forEach((v, k) => {
            if (!['content-encoding', 'content-length', 'transfer-encoding', 'set-cookie'].includes(k)) res.setHeader(k, v);
          });
          // Web filters (e.g. Sophos) hold back application/x-ndjson until the response is complete but let real SSE
          // through – so every JSON line goes out as an SSE "data:" event (the client strips the prefix again).
          if (upstream.body && /x-ndjson/i.test(upstream.headers.get('content-type') ?? '')) {
            res.setHeader('content-type', 'text/event-stream');
            res.setHeader('cache-control', 'no-cache, no-transform');
            res.flushHeaders();
            let rest = '';
            const dec = new TextDecoder();
            for await (const chunk of upstream.body as any) {
              const lines = (rest + dec.decode(chunk, { stream: true })).split('\n');
              rest = lines.pop() ?? '';
              for (const line of lines) if (line.trim()) res.write(`data: ${line}\n\n`);
            }
            if (rest.trim()) res.write(`data: ${rest}\n\n`);
            res.end();
            return;
          }
          if (upstream.body) Readable.fromWeb(upstream.body as any).pipe(res);
          else res.end();
        } catch (e) {
          res.statusCode = 502;
          res.end('proxy error: ' + (e as Error).message);
        }
      });
    },
  };
}

/** the built app says what its pages may load and run (the dev server needs inline code for its hot reload) */
const securityPolicy = (): Plugin => ({
  name: 'security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
});

export default defineConfig({
  // the app's version – plugins may name the oldest one they work with (shap3d.minAppVersion)
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? JSON.parse(readFileSync('package.json', 'utf8')).version) },
  plugins: [vue(), tailwindcss(), aiProxy(), convertBridge(), assetProxy(), remoteApi(), securityPolicy()],
  // Tauri (desktop app): keep its output visible, never switch ports, and don't watch the Rust side
  clearScreen: false,
  server: { strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
});
