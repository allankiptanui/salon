import { defineConfig } from 'vitest/config';
import path from 'node:path';
export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } }, // lets component smoke tests render TSX (tsconfig keeps jsx:preserve for Next)
  resolve: { alias: { '@': path.resolve(__dirname) } },
  test: { include: ['tests/**/*.test.ts'] }
});
