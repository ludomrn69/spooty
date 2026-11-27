import swc from 'unplugin-swc';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { defineConfig } from 'vitest/config';

// Never touch the real database nor the real downloads: set before the app is loaded
const workDir = mkdtempSync(join(tmpdir(), 'spooty-e2e-'));

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: {
      SPOOTY_E2E_DIR: workDir,
      DB_PATH: join(workDir, 'db.sqlite'),
      DOWNLOADS_PATH: join(workDir, 'downloads'),
      FE_PATH: workDir,
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
