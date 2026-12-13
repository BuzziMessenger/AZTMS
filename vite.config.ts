import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/AZTMS/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/AZTMS/',
          name: 'AZexpress Transport TMS',
          short_name: 'AZexpress',
          description: 'Rittenadministratie, verplichte live GPS-tracking en mobiele ritmeldingen voor AZexpress.',
          theme_color: '#111214',
          background_color: '#f7f4ec',
          display: 'standalone',
          start_url: '/AZTMS/',
          scope: '/AZTMS/',
          icons: [
            { src: '/AZTMS/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/AZTMS/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/AZTMS/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
        devOptions: { enabled: true, type: 'module' },
      }),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) { return; }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: { alias: { '@': path.resolve(__dirname, '.') } },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: { outDir: 'dist' },
  };
});
