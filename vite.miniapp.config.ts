import { defineConfig } from 'vite';
// Telegram Mini App → served by the Khwan server at /app/
export default defineConfig({
  root: 'miniapp',
  base: '/app/',
  build: { outDir: '../dist/app', emptyOutDir: true, target: 'es2020' },
});
