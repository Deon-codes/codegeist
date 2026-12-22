import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative asset paths keep the build usable as Forge Custom UI.
// Port map: 5173 Member 2, 5174-5175 Member 1, 5176 this module, 5177 Member 4.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // src/workspace shows Member 4's module from ../project-drift.
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { host: '127.0.0.1', port: 5176, strictPort: true, fs: { allow: ['..'] } },
});
