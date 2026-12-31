import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

const PAGE_SUMMARY =
  'Trading account dashboard: record each day’s profit or loss and withdrawal, and follow the balance through four capital levels up to a final goal. Shows the target and loss limit of every trading day, weekly and monthly targets, charts and theoretical projections. Dark financial dashboard with a sidebar and translucent glass panels, or solid ones.'

/** `--mode page` packs everything into one HTML file, for hosting as a single page. */
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    mode === 'page' && viteSingleFile(),
    mode === 'page' && {
      name: 'page-summary',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'claude:search', content: PAGE_SUMMARY }, injectTo: 'head' },
      ],
    },
  ],
  // Only needed by jsPDF features this app does not use (HTML and SVG rendering).
  resolve: {
    alias: Object.fromEntries(
      ['html2canvas', 'dompurify', 'canvg'].map((name) => [name, '/src/lib/empty.ts']),
    ),
  },
  build: { outDir: mode === 'page' ? 'dist-page' : 'dist', chunkSizeWarningLimit: 1500 },
  // Specs are named *.spec.ts so the diary's `node --test` at the repo root never picks them up.
  test: { include: ['tests/**/*.spec.ts'] },
}))
