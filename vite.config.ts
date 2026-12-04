/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the build works from any path: GitHub Pages serves it
  // under /chessly-explorer/, a local static server from the root.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'exporter/bookmarklet.txt', 'exporter/console-snippet.js'],
      manifest: {
        name: 'Chessly Explorer',
        short_name: 'Explorer',
        description: 'Look up what your Chessly opening courses play in any position.',
        theme_color: '#2b2a28',
        background_color: '#2b2a28',
        display: 'standalone',
        start_url: '.',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // The book is not part of the site: it comes from the sheets function
        // and the app keeps its own copy in IndexedDB for offline use.
        globPatterns: ['**/*.{js,css,html,svg,txt}'],
        // Stockfish (2 MB) is fetched only by those who turn it on, then kept
        // for offline use. Its file names carry its version.
        globIgnores: ['engine/**'],
        runtimeCaching: [{ urlPattern: /\/engine\/stockfish-[^/]+\.(js|wasm)$/, handler: 'CacheFirst', options: { cacheName: 'engine' } }],
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    env: { VITE_BOOK_URL: 'https://book.test/', VITE_GOOGLE_CLIENT_ID: 'test-client' },
  },
});
