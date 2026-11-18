import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '');
  const proxy = { '/api': { target: `http://127.0.0.1:${env.PORT || 3000}`, ws: true } };
  return {
    plugins: [react()],
    server: { port: Number(env.WEB_PORT || 5173), proxy },
    preview: { proxy },
  };
});
