import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, project, '');
  return {
    root: fileURLToPath(new URL('./ui', import.meta.url)),
    base: '/app/',
    plugins: [react()],
    build: { outDir: '../dist/ui', emptyOutDir: true },
    server: {
      host: '127.0.0.1',
      port: 5173,
      proxy: { '/api': { target: `http://127.0.0.1:${process.env.NODE_PORT || env.NODE_PORT || 3000}`, changeOrigin: true } },
    },
  };
});
