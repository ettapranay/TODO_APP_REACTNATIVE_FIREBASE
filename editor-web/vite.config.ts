import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {viteSingleFile} from 'vite-plugin-singlefile';
import path from 'node:path';

// Builds the web editor into ONE self-contained html file (scripts/build-editor.mjs turns it into a TS string).
export default defineConfig({
  root: __dirname,
  plugins: [react(), viteSingleFile()],
  resolve: {
    // Shared bridge files import BridgeExtension from the package root (React Native build). In the web bundle that must be
    // the package's '/web' build instead.
    alias: [{find: /^@10play\/tentap-editor$/, replacement: '@10play/tentap-editor/web'}],
    dedupe: ['react', 'react-dom'],
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
  },
});
