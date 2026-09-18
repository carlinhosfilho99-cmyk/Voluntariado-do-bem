import { defineConfig } from 'vite';

/**
 * Em desenvolvimento o cliente roda em :5173 e o servidor de jogo em :3001.
 * Sem este proxy o socket tentaria conectar em :5173 e nada funcionaria — e o
 * `npm run dev`, que e o caminho principal da documentacao, estaria quebrado.
 * Com o proxy, o cliente sempre fala com a propria origem, em dev e em
 * producao, e nao existe configuracao de URL para o usuario errar.
 */
const SERVIDOR = process.env.DEV_SERVER_URL ?? 'http://localhost:3001';

export default defineConfig({
  // appType 'spa' (padrao) ja devolve index.html em /join/BAH123.
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/socket.io': { target: SERVIDOR, ws: true, changeOrigin: true },
      '/health': { target: SERVIDOR, changeOrigin: true },
    },
  },
  preview: {
    port: 5173,
    host: true,
    proxy: {
      '/socket.io': { target: SERVIDOR, ws: true, changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
  },
});
