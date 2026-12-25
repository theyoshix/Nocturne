import { defineConfig } from 'vite'

export default defineConfig({
  clearScreen: false,
  server: { port: 5190, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  // The window, and the page phones get (see src-tauri/src/pocket.rs).
  build: { target: 'chrome130', rollupOptions: { input: ['index.html', 'phone.html'] } },
})
