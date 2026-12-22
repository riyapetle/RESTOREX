/**
 * vite.config.js — React + Tailwind v4 build config.
 * The @tailwindcss/vite plugin means no tailwind.config.js or PostCSS
 * setup is needed; utility classes come from index.css's @import.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
  },
});
