import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// The Maps key as typed into the host's settings can carry invisible characters (a byte-order mark came in with a paste).
// Google accepts such a key but then draws no map tiles, so every map was a blank beige box. Strip anything that is not
// part of a key, once, for every page that reads VITE_GOOGLE_MAPS_API_KEY.
const mapsKey = (loadEnv(process.env.NODE_ENV === 'development' ? 'development' : 'production', process.cwd(), 'VITE_').VITE_GOOGLE_MAPS_API_KEY || '').replace(/[^A-Za-z0-9_-]/g, '');

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'logoksf.png'],
      manifest: {
        name: 'KSF Command Center',
        short_name: 'KSF',
        description: 'Koinonia Security Force operations dashboard',
        start_url: '/role-selector',
        scope: '/',
        display: 'standalone',
        background_color: '#111827',
        theme_color: '#111827',
        orientation: 'portrait-primary',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app is one big file now (over the default 2 MiB limit); without this the build refuses it.
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Don't cache /api/* responses in the app-shell precache - this is a
        // live operations dashboard (incidents, broadcasts, locations); a
        // stale cached API response would be actively dangerous, not just
        // inconvenient. Only the built JS/CSS/HTML app shell is precached,
        // so the app still *opens* offline, but every real request still
        // goes to the network.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/api\.koinoniaspecialforces\.site\/api\/v1\/.*/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080', // Local backend (docker compose)
        changeOrigin: true,
        secure: false,
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, '/api'), // Ensure the /api prefix is maintained
        configure: (proxy, _options) => {
          proxy.on('error', (err, _req, _res) => {
            console.log('proxy error', err);
          });
          proxy.on('proxyReq', (proxyReq, req, _res) => {
            console.log('Sending Request to the Target:', req.method, req.url);
          });
          proxy.on('proxyRes', (proxyRes, req, _res) => {
            console.log('Received Response from the Target:', proxyRes.statusCode, req.url);
          });
        },
      },
    },
  },
  define: {
    global: 'globalThis',
    'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify(mapsKey),
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
});