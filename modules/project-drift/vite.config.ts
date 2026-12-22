import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Local dashboard for drift findings only. It reads mock data through the
// module engine. No Forge runtime, no network calls, no backend.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: 'dist-dashboard',
  },
});
