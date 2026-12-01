import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { defineConfig } from 'vitest/config';

// Data files PDF.js fetches while drawing some PDFs: character maps, the
// standard fonts, image decoders and colour profiles. They are served from
// pdfjs/ beside the app. See src/view/pdf.ts.
const pdfJsData = ['cmaps', 'standard_fonts', 'wasm', 'iccs'].map((folder) => ({
  src: `node_modules/pdfjs-dist/${folder}/*`,
  dest: `pdfjs/${folder}`,
  rename: { stripBase: 3 },
}));

export default defineConfig({
  // Relative asset paths, so the build works at github.io/open-present/
  // and at the root of a local preview server alike.
  base: './',
  plugins: [svelte(), viteStaticCopy({ targets: pdfJsData })],
  test: {
    // format/ and model/ stay free of DOM code, so unit tests run in plain Node.
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
