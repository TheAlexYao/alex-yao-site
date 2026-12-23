// Manual smoke server: the real Worker on http://127.0.0.1:8787 with in-memory D1 and a fake Resend.
// bun test/serve-local.ts   (not part of bun test)
import { setup } from './helpers';
const h = setup({ PUBLIC_BASE_URL: 'http://127.0.0.1:8787' });
const realFetch = globalThis.fetch;
const port = Number(process.env.PORT ?? 8787);
Bun.serve({
  port,
  hostname: '127.0.0.1',
  fetch: (req) => {
    const url = new URL(req.url);
    return h.request(url.pathname + url.search, { method: req.method, headers: req.headers, body: req.body as any, ip: '127.0.0.1' });
  },
});
console.log(`alexyao-list (local, fake Resend) on http://127.0.0.1:${port}. Admin token: see test/helpers.ts`);
void realFetch;
