import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    // /join/BAH123 tem que servir o index em desenvolvimento tambem.
    fs: { strict: false },
  },
  preview: { port: 5173, host: true },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
});
