import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Dev server for testing on a phone over the local network:
// - HTTPS (self-signed) because phones only share GPS with secure pages.
// - host: true exposes the app on the laptop's network address.
// - /api is proxied to the Express API, so the phone only talks to this server
//   and the API itself stays bound to localhost.
// Set NO_HTTPS=1 for a plain-HTTP desktop preview (no certificate warning).
export default defineConfig({
  plugins: process.env.NO_HTTPS ? [react()] : [react(), basicSsl()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:5001', changeOrigin: true },
    },
  },
});
