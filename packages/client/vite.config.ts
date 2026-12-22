import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: `${root}assets`,
  base: './',
  server: { port: 5180, strictPort: true, fs: { allow: [root] }, watch: { ignored: ['**/blender/**', '**/references/**'] } },
  preview: { port: 5181, strictPort: true },
  build: { outDir: `${root}dist`, emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 4000 },
});
