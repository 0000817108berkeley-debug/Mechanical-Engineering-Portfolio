import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(async ({ command, mode }) => ({
  base: './',
  plugins: [react(), ...(command === 'serve' && mode !== 'production' ? [(await import('./server/local-editor')).localEditorPlugin()] : [])],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, allowedHosts: ['localhost'] },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { sourcemap: false },
}));
