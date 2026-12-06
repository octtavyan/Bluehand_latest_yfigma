import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

const siteUrl = process.env.VITE_SITE_URL?.replace(/\/+$/, '')

export default defineConfig({
  plugins: [
    {
      name: 'site-url-html',
      transformIndexHtml: (html: string) => (siteUrl ? html.replaceAll('https://bluehand.ro', siteUrl) : html),
    },
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/app'),
    },
  },
})
