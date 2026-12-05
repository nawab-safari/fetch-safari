import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': projectRoot,
    },
  },
  server: {
    host: '0.0.0.0',
    // Allow the hosted preview origin while retaining Vite's normal host checks elsewhere.
    allowedHosts: ['.e2b.app'],
    // HMR can be disabled in hosted workspaces to avoid unnecessary file watching.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
