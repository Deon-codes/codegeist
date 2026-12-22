import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative asset paths keep the build usable as Forge Custom UI.
// Port map: 5173 Member 2, 5174 Member 1, 5175 server, 5176 this workspace, 5177 Member 4.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // Member 1's service worker, for device notifications.
  publicDir: '../personal-execution/public',
  // The workspace embeds the other members' source from the repo.
  resolve: { dedupe: ['react', 'react-dom'] },
  server: {
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:5175' },
    fs: { allow: ['../..'] },
  },
});
