// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = process.env.API_URL ?? 'http://127.0.0.1:7071';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Use the shared TypeScript sources directly (no build step for the workspace package).
      '@radar/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
  preview: {
    port: Number(process.env.WEB_PORT ?? 4173),
    proxy: { '/api': { target: apiTarget, changeOrigin: false } },
  },
  build: {
    sourcemap: true,
    // vis-timeline is ~550 kB; it is loaded lazily, only when the timeline view is shown.
    chunkSizeWarningLimit: 600,
  },
});
