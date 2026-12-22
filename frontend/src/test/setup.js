/**
 * src/test/setup.js — loaded before every frontend test file.
 * Adds the jest-dom matchers (toBeInTheDocument, toHaveValue…) and guarantees
 * the DOM is torn down between tests so localStorage/DOM never leak.
 */
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
