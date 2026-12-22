import { defineConfig } from 'vite';

export default defineConfig(({ command, mode }) => ({
  base: './',
  define: { __DEV_TOOLS__: command === 'serve' || mode === 'playtest' },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
    chunkSizeWarningLimit: 600,
  },
  server: { host: true },
}));
