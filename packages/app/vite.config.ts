import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The app consumes the editor's source directly so `npm run dev` works without
// building the library first. Published consumers use the `dist/` entry points.
const editorSrc = fileURLToPath(new URL('../editor/src', import.meta.url));

// GitHub Pages serves the site from /yuque-editor/, a static host from /.
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@qirong7777/yuque-editor/ui', replacement: `${editorSrc}/ui/index.ts` },
      { find: /^@qirong7777\/yuque-editor$/, replacement: `${editorSrc}/index.ts` },
    ],
  },
  server: {
    host: '127.0.0.1',
    fs: { allow: ['..'] },
  },
});
