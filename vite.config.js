import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The React app lives in web/. In dev, /api is proxied to the local API server (server/server.js).
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': `http://localhost:${process.env.PORT || 8787}` },
  },
  build: { outDir: 'dist', emptyOutDir: true },
  test: { root: '.', include: ['evals/**/*.test.js', 'lib/**/*.test.js', 'api/**/*.test.js', 'server/**/*.test.js', 'web/src/**/*.test.{js,jsx}'] },
});
