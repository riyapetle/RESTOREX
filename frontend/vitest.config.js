/**
 * vitest.config.js — frontend test config (kept separate from vite.config.js
 * so the app build never carries test-only setup, and Tailwind is not needed
 * to assert behaviour). Run with `npm test`.
 */
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true, // describe/it/expect without imports
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    restoreMocks: true,
    // a jsdom file costs ~2.5s to boot on this laptop, and the whole suite runs
    // several files at once; the 5s default is enough for one file alone but
    // flakes when eight are competing for CPU. Generous, but it still fails a
    // test that really hangs rather than hiding it.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
