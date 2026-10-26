/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const BOOK_SOURCE = 'data/chessly-book.json';

/**
 * Ships the committed book as `book.json` next to the app, so every device
 * opens with the courses already loaded. The repo copy is pretty-printed for
 * readable diffs between exports; the served copy is compact (9.3 MB against
 * 12.4 MB for a full export). Without a committed book the app falls back to
 * manual import.
 */
function bundledBook(): Plugin {
  const read = () => (existsSync(BOOK_SOURCE) ? JSON.stringify(JSON.parse(readFileSync(BOOK_SOURCE, 'utf8'))) : undefined);
  return {
    name: 'bundled-book',
    configureServer(server) {
      server.middlewares.use('/book.json', (_req, res, next) => {
        const json = read();
        if (!json) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(json);
      });
    },
    generateBundle() {
      const json = read();
      if (json) this.emitFile({ type: 'asset', fileName: 'book.json', source: json });
    },
  };
}

export default defineConfig({
  // Relative base so the build works from any path (Cloudflare Pages, a
  // subfolder, or a local static server).
  base: './',
  plugins: [
    react(),
    bundledBook(),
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
        // book.json (several MB) stays out of the precache: the app keeps its
        // own copy in IndexedDB, which is what makes it work offline.
        globPatterns: ['**/*.{js,css,html,svg,txt}'],
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
  },
});
