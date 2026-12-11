import fs from 'fs';
import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  const loaded = loadEnv(mode, process.cwd(), 'VITE_');

  // Local dev convenience only: if VITE_FIREBASE_* env vars are absent during `serve`,
  // hydrate them into process.env from the local workspace config file if present.
  // Production builds (e.g. Netlify) rely strictly on environment variables.
  if (command === 'serve' && !loaded.VITE_FIREBASE_API_KEY && !process.env.VITE_FIREBASE_API_KEY) {
    const localConfigPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
    if (fs.existsSync(localConfigPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(localConfigPath, 'utf8'));
        if (raw.apiKey) process.env.VITE_FIREBASE_API_KEY = raw.apiKey;
        if (raw.authDomain) process.env.VITE_FIREBASE_AUTH_DOMAIN = raw.authDomain;
        if (raw.projectId) process.env.VITE_FIREBASE_PROJECT_ID = raw.projectId;
        if (raw.storageBucket) process.env.VITE_FIREBASE_STORAGE_BUCKET = raw.storageBucket;
        if (raw.messagingSenderId) process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = raw.messagingSenderId;
        if (raw.appId) process.env.VITE_FIREBASE_APP_ID = raw.appId;
        if (raw.firestoreDatabaseId) process.env.VITE_FIREBASE_DATABASE_ID = raw.firestoreDatabaseId;
      } catch {
        // Ignore malformed local config; runtime will report missing env vars cleanly
      }
    }
  }

  return {
    base: '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase')) return 'firebase';
            if (
              id.includes('node_modules/gsap') ||
              id.includes('node_modules/framer-motion') ||
              id.includes('node_modules/lenis')
            ) {
              return 'motion';
            }
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/react-router')
            ) {
              return 'vendor';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
