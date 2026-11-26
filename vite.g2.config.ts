import { defineConfig } from 'vite';
// Glasses app → served by the Khwan server at /g2/
export default defineConfig({
  root: 'app',
  base: '/g2/',
  build: { outDir: '../dist/g2', emptyOutDir: true, target: 'es2020' },
});
