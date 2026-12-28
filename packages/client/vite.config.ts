import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  publicDir: resolve(__dirname, 'public'),
  resolve: {
    alias: {
      '@classroom-arena/shared': resolve(__dirname, '../shared/src/index.ts')
    }
  },
  assetsInclude: ['**/*.glb'],
  server: {
    host: '0.0.0.0',
    port: 5173
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022'
  }
});
