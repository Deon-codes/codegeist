import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Builds the workspace as Forge Custom UI into forge-app/static/workspace.
// Run with: npm run build:forge
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  // The project root, so Tailwind scans src/ for the classes the workspace uses.
  root: here('./'),
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@forge/bridge': here('../../forge-app/node_modules/@forge/bridge') },
  },
  build: { outDir: here('../../forge-app/static/workspace'), emptyOutDir: true, rollupOptions: { input: here('./forge.html') }, target: 'es2022', chunkSizeWarningLimit: 2000 },
  server: { fs: { allow: [here('../..')] } },
});
