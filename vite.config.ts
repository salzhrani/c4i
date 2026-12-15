import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative base so the same build works at a domain root and under a
  // GitHub Pages project path (https://<user>.github.io/<repo>/).
  base: './',
  plugins: [react()],
})
