import { defineConfig } from 'vite'

export default defineConfig({
  clearScreen: false,
  server: { port: 5190, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'chrome130' },
})
