import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative asset paths keep the build usable as Forge Custom UI.
// Port map: 5173 Member 2, 5174-5175 Member 1, 5176 this workspace, 5177 Member 4.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // The workspace embeds Member 1, Member 2 and Member 4 source from the repo.
  resolve: { dedupe: ['react', 'react-dom', 'react-router-dom'] },
  server: {
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    fs: { allow: ['../..'] },
    // Member 1's standalone backend serves its API on 5175.
    proxy: { '/api': 'http://127.0.0.1:5175' },
  },
});
