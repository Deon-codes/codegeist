import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative asset paths keep the build usable as Forge Custom UI.
// Ports 5173-5175 belong to the Member 1 and Member 4 modules.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // src/workspace shows Member 4's module from ../project-drift.
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { host: '127.0.0.1', port: 5176, strictPort: true, fs: { allow: ['..'] } },
});
