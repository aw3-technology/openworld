import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { defineConfig } from 'vite';
import { fill, writePages } from './site/pages.ts';

const partial = (name: string) => readFileSync(new URL(`./site/${name}.html`, import.meta.url), 'utf8');
export const PAGES = ['docs', 'mission', 'about', 'compare', 'contact', 'terms', 'privacy'];

export default defineConfig({
  plugins: [
    {
      // The same server code as production, with a Postgres that lives in .data.
      name: 'openworld-api',
      configureServer(server) {
        if (process.env.VITEST) return;
        const ready = Promise.all([import('./server/app.ts'), import('./server/local.ts').then((m) => m.localDatabase('.data'))]);
        server.middlewares.use('/api', async (req, res) => {
          const [{ handle }, db] = await ready;
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const r = await handle(new Request(`http://localhost${req.originalUrl}`, { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined }), db, 'local');
          res.writeHead(r.status, Object.fromEntries(r.headers));
          res.end(Buffer.from(await r.arrayBuffer()));
        });
      },
    },
    {
      name: 'openworld-pages',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          fill(html.replace(/<!-- (head|header|footer) -->/g, (_, name: string) => partial(name)).replace('<!-- icons -->', () => partial('icons'))),
      },
      writeBundle: ({ dir }) => writePages(pathToFileURL(`${dir}/`), PAGES),
    },
  ],
  server: { watch: { ignored: ['**/.worktrees/**', '**/downloads/**'] } },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: ['index.html', '404.html', ...PAGES.map((p) => `${p}.html`)],
      // three.js rarely changes, so it's kept apart. Coming back after an update, people already have it.
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/](three|n8ao)[\\/]/ }] } },
    },
  },
});
