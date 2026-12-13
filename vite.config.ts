/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

function injectProductionWebViewCsp(): Plugin {
  const cspContent =
    "default-src 'self' https://localhost; script-src 'self' https://localhost; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://localhost; font-src 'self' https://fonts.gstatic.com data: https://localhost; img-src 'self' data: blob: https:; connect-src 'self' https://localhost https://gclbfgszstthdsbtwsjg.supabase.co wss://gclbfgszstthdsbtwsjg.supabase.co https://www.emsifa.com; worker-src 'self' https://localhost; manifest-src 'self' https://localhost; object-src 'none'; base-uri 'self'; form-action 'self';";

  return {
    name: 'tibyan-production-webview-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${cspContent}" />`
      );
    },
  };
}

// Tibyan Employee Hub — Vite Configuration (Design System Updated)
export default defineConfig({
  plugins: [react(), injectProductionWebViewCsp()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/supabase-api': {
        target: 'https://gclbfgszstthdsbtwsjg.supabase.co',
        changeOrigin: true,
        secure: true,
        ws: true,
        rewrite: (p) => p.replace(/^\/supabase-api/, ''),
        configure: (proxy, _options) => {
          proxy.on('proxyReq', (proxyReq) => {
            // Replace origin with Supabase domain so Supabase Cloud accepts the request cleanly
            proxyReq.setHeader('Origin', 'https://gclbfgszstthdsbtwsjg.supabase.co');
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            // Restrict local dev proxy CORS strictly to loopback localhost origins
            const reqOrigin = req.headers.origin || '';
            const safeOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)
              ? reqOrigin
              : 'http://localhost:5173';
            proxyRes.headers['access-control-allow-origin'] = safeOrigin;
            proxyRes.headers['access-control-allow-credentials'] = 'true';
            proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD';
            proxyRes.headers['access-control-allow-headers'] = '*';
          });
          proxy.on('error', (err, req, res) => {
            if (res && 'writeHead' in res && !res.headersSent) {
              const reqOrigin = req?.headers?.origin || '';
              const safeOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)
                ? reqOrigin
                : 'http://localhost:5173';
              res.writeHead(503, {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': safeOrigin,
                'Access-Control-Allow-Credentials': 'true',
                'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
                'Access-Control-Allow-Headers': '*',
                'X-Tibyan-Dev-Proxy-Error': '1',
              });
              res.end(
                JSON.stringify({
                  code: 'DEV_PROXY_UNREACHABLE',
                  message: 'Supabase upstream unreachable via local dev proxy',
                  reason: err?.message || 'Upstream unavailable',
                })
              );
            } else if (res && 'destroy' in res && typeof res.destroy === 'function') {
              try {
                res.destroy();
              } catch {
                // ignore socket destroy error
              }
            }
          });
        },
      },
    },
    watch: {
      ignored: [
        '**/dist/**',
        '**/.git/**',
        '**/node_modules/**',
        '**/*.md',
        '**/docs/**',
        '**/supabase/**',
        '**/.gemini/**',
      ],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', 'zustand'],
          motion: ['motion', 'animejs'],
          supabase: ['@supabase/supabase-js'],
          icons: ['lucide-react', '@remixicon/react'],
          excel: ['xlsx'],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/test/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/reference neumorphism style/**'],
    testTimeout: 15000,
  },
});
