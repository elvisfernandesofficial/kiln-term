import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: {
      // Cargo's build output is huge and its files are locked on Windows
      // (EBUSY); never let Vite watch the Rust side.
      ignored: ["**/src-tauri/**"],
    },
  },
  build: { target: "es2021", chunkSizeWarningLimit: 1500 },
});
