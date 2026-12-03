import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// A buildből származó verzió: dátum alapú szám (ÉÉÉÉ.HH.NN) és a build (frissítés) időpontja.
const now = new Date()
const pad = (n: number) => String(n).padStart(2, '0')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_VERZIO__: JSON.stringify(`${now.getUTCFullYear()}.${pad(now.getUTCMonth() + 1)}.${pad(now.getUTCDate())}`),
    __BUILD_IDO__: JSON.stringify(now.toISOString()),
  },
})
