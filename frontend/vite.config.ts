import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In dev, /api goes to FastAPI (uvicorn on :8000, or PODVITALS_API). In production FastAPI serves dist/ itself.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  server: { proxy: { '/api': process.env.PODVITALS_API ?? 'http://127.0.0.1:8000' } },
})
