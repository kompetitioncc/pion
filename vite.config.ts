import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the same build runs from a web root, a sub-path and inside Capacitor (capacitor://localhost)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2021', chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
