import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * GitHub Pages project sites live at /<repo>/, so the build needs a configurable base.
 * The deploy workflow sets BASE_PATH; local dev and root deployments fall back to "/".
 */
function normalizeBase(value: string | undefined): string {
  if (!value || value === '/') return '/'
  const trimmed = value.replace(/^\/+/, '').replace(/\/+$/, '')
  return `/${trimmed}/`
}

const base = normalizeBase(process.env.BASE_PATH)
const asset = (path: string) => `${base}${path.replace(/^\//, '')}`

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // The glob pattern below already precaches every PNG, so this only adds duplicates.
      includeManifestIcons: false,
      manifest: {
        name: 'Routine — daily time blocks',
        short_name: 'Routine',
        description: 'Plan your day in time blocks, check them off, and keep your streak.',
        theme_color: '#080b16',
        background_color: '#080b16',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: asset('icons/icon-192.png'), sizes: '192x192', type: 'image/png' },
          { src: asset('icons/icon-512.png'), sizes: '512x512', type: 'image/png' },
          { src: asset('icons/maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
})
