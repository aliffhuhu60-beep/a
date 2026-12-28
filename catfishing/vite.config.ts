/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative URLs, so the built game runs from any folder or sub-path.
  base: './',
  plugins: [react()],
  server: { host: true, port: 5180 },
  preview: { host: true, port: 4180 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
