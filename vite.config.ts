/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content-Security-Policy of the built app: everything comes from this site.
 * Build only: the dev server injects inline scripts for hot reloading.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  // Radix injects <style> elements (scroll locking).
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  }
}

/** Vite writes its own script tag and forgets that index.html asks to paint nothing before the script has run. */
function blockingScript(): Plugin {
  return {
    name: 'blocking-script',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const blocking = html.replace('<script type="module"', '<script type="module" blocking="render"')
        if (blocking === html) throw new Error('No module script found to make render-blocking')
        return blocking
      },
    },
  }
}

/** What only a page on the web needs: its address, icons, installing and previews of shared links. */
function withoutWebTags(): Plugin {
  return {
    name: 'without-web-tags',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/<link rel="(canonical|icon|apple-touch-icon|manifest)"[^>]*>\s*/g, '')
          .replace(/<meta (property="og:|name="twitter:)[^>]*>\s*/g, ''),
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The Mac app: the same page, from the app itself and not from a site.
  const desktop = mode === 'desktop'
  return {
    base: desktop ? '/' : '/needle-vinyl-player/',
    publicDir: desktop ? false : 'public',
    plugins: [
      react(),
      tailwindcss(),
      contentSecurityPolicy(),
      blockingScript(),
      // Only builds src/sw.ts with the list of files to store. The page registers it in src/state/updates.ts.
      desktop
        ? withoutWebTags()
        : VitePWA({
            strategies: 'injectManifest',
            srcDir: 'src',
            filename: 'sw.ts',
            manifest: false,
            injectRegister: false,
            injectManifest: { globPatterns: ['**/*.{js,css,html,woff2,flac,svg,ico,webmanifest}'] },
          }),
    ],
    // Never inline assets as data: URLs; the policy above would block fonts and worklets.
    build: { assetsInlineLimit: 0, outDir: desktop ? 'dist-desktop' : 'dist' },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Vitest empties CSS imports; src/theme-color.test.ts reads this one as text.
      css: { include: /index\.css\?raw$/ },
    },
  }
})
