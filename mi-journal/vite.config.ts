import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// La versión publicada solo puede hablar consigo misma: ningún texto puede salir a otro servidor.
const soloLocal: Plugin = {
  name: 'solo-local',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
          "font-src 'self' data:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
}

// Versión para abrir dentro de Claude: allí no hay service worker ni instalación, y el visor pone su propia política.
const paraClaude: Plugin = {
  name: 'para-claude',
  transformIndexHtml: {
    order: 'post',
    handler: (html) =>
      html
        .replace(/\s*<link rel="(icon|apple-touch-icon|manifest)"[^>]*>/g, '')
        .replace(
          '</title>',
          `</title>
    <meta name="claude:search" content="Un journal personal en español para escribir libremente cada día. Calendario mensual en una portada que cambia de color cada mes y una hoja en blanco por día, con la fecha en grande, con guardado automático, buscador, descargas en PDF, Word, TXT, Markdown, CSV y JSON, y copia de seguridad que se puede restaurar. También: diario, cuaderno, bitácora." />`,
        ),
  },
}

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'claude' ? false : 'public',
  build: { target: 'es2022', chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
  plugins: [
    react(),
    mode === 'claude' ? paraClaude : soloLocal,
    VitePWA({
      disable: mode === 'claude',
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      workbox: {
        // Todo se guarda al instalar, también las fuentes del PDF, para poder descargar sin internet.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'Mi journal',
        short_name: 'Mi journal',
        description: 'Un journal personal para escribir libremente cada día.',
        lang: 'es',
        display: 'standalone',
        background_color: '#5c1a36',
        theme_color: '#5c1a36',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}))
