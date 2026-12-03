import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base relativa: funciona en GitHub Pages (/Python/), en cualquier subcarpeta y dentro de Capacitor.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { host: true },
  build: { chunkSizeWarningLimit: 1500 },
})
