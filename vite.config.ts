/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Tibyan Employee Hub — Vite Configuration (Design System Updated)
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/supabase-api': {
        target: 'https://bijibaewmhlbnzgnyuoe.supabase.co',
        changeOrigin: true,
        secure: true,
        ws: true,
        rewrite: (p) => p.replace(/^\/supabase-api/, ''),
        configure: (proxy, _options) => {
          proxy.on('proxyReq', (proxyReq) => {
            // Replace origin with Supabase domain so Supabase Cloud accepts the request cleanly
            proxyReq.setHeader('Origin', 'https://bijibaewmhlbnzgnyuoe.supabase.co');
          });
          proxy.on('proxyRes', (proxyRes, req) => {
            // Guarantee Access-Control-Allow-Origin dynamically matches the local dev port (5173, 5174, etc.)
            proxyRes.headers['access-control-allow-origin'] = req.headers.origin || '*';
            proxyRes.headers['access-control-allow-credentials'] = 'true';
            proxyRes.headers['access-control-allow-methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD';
            proxyRes.headers['access-control-allow-headers'] = '*';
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
          supabase: ['@supabase/supabase-js'],
          icons: ['lucide-react'],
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
