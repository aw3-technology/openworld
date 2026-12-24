import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const partial = (name: string) => readFileSync(new URL(`./site/${name}.html`, import.meta.url), 'utf8');
export const PAGES = ['docs', 'mission', 'about', 'contact', 'terms', 'privacy'];

export default defineConfig({
  plugins: [
    {
      name: 'openworld-pages',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html.replace(/<!-- (head|header|footer) -->/g, (_, name: string) => partial(name)),
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: ['index.html', ...PAGES.map((p) => `${p}.html`)] },
  },
});
