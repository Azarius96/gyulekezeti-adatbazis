import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'

// A buildből származó verzió: dátum alapú szám (ÉÉÉÉ.HH.NN) és a rövid commit-azonosító. A commit a
// Docker buildben a SOURCE_COMMIT változóból jön (Coolify adja), helyben a git-ből; ha egyik sincs, üres.
function commit(): string {
  const env = process.env.SOURCE_COMMIT
  if (env) return env.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

const now = new Date()
const pad = (n: number) => String(n).padStart(2, '0')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_VERZIO__: JSON.stringify(`${now.getUTCFullYear()}.${pad(now.getUTCMonth() + 1)}.${pad(now.getUTCDate())}`),
    __BUILD_IDO__: JSON.stringify(now.toISOString()),
    __BUILD_COMMIT__: JSON.stringify(commit()),
  },
})
