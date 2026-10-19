import { defineConfig } from 'vite';

// Builds the exporter as one self-contained IIFE; scripts/make-bookmarklet.mjs
// then wraps it as a javascript: URL. Output goes to public/exporter so the app
// can offer the bookmarklet for drag-install and serve it offline.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'public/exporter',
    emptyOutDir: true,
    target: 'es2020',
    minify: true,
    lib: {
      entry: 'src/exporter/main.ts',
      formats: ['iife'],
      name: 'ChesslyExplorerExporter',
      fileName: () => 'exporter.js',
    },
  },
});
