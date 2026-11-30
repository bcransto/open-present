import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the build works at github.io/open-present/
  // and at the root of a local preview server alike.
  base: './',
  plugins: [svelte()],
  test: {
    // format/ and model/ stay free of DOM code, so unit tests run in plain Node.
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
});
