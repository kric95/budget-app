/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const CSP = [
  "default-src 'self'",
  "connect-src 'self' https://api.github.com",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "script-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

/** Indsætter Content Security Policy – kun i produktionsbuildet (dev-serveren bruger inline-scripts). */
function cspPlugin(): Plugin {
  return {
    name: 'budget-csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

export default defineConfig({
  base: '/budget-app/',
  plugins: [react(), cspPlugin()],
  test: {
    passWithNoTests: true,
  },
})
