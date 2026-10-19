/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the build works from any path (Cloudflare Pages, a
  // subfolder, or a local static server).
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
        globPatterns: ['**/*.{js,css,html,svg,txt}'],
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
  },
});
