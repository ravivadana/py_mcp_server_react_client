import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/mcp': {
        target: 'http://localhost:8000', // Change to your MCP server port
        changeOrigin: true,
      },
    },
  },
})
