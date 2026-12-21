import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  plugins: [svelte({ configFile: false })],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // Inlined data: URLs would be blocked by the CSP (default-src 'self').
    assetsInlineLimit: 0,
  },
  server: {
    proxy: {
      // changeOrigin stays false so the server's Origin/Host check still passes.
      '/ws': { target: 'ws://127.0.0.1:3000', ws: true },
    },
  },
});
