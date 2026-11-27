import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
  },
  // SWC emits the decorator metadata NestJS relies on (esbuild does not)
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
