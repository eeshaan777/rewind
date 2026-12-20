import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  // Keep the editor cacheable across changes to Rewind's own code.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Keep shared import helpers out of Monaco so the app has no static
            // dependency on the editor, and app changes do not rehash the editor.
            { name: 'runtime', test: /\0(rolldown\/runtime|vite\/preload-helper)\.js/ },
            { name: 'monaco', includeDependenciesRecursively: false, test: /node_modules\/monaco-editor\// },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
