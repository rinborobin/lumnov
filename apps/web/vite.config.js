import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// URLs come from the repo root .env (WEB_URL, TRANSFER_URL), like every other service.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const web = new URL(env.WEB_URL || 'http://localhost:5173');
  return {
    plugins: [react()],
    server: {
      port: Number(web.port) || 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: env.TRANSFER_URL || 'http://localhost:4001',
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
    },
  };
});
