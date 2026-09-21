import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset URLs keep the same build deployable at a domain root,
  // a subpath (for example GitHub Pages), or a static preview artifact.
  base: './',
  plugins: [react()],
})
