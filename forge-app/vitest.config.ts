import { defineConfig } from 'vitest/config';

// Own config so Vitest does not pick up the repo-root vite.config.ts (Member 2's app).
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node' } });
