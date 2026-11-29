import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Force y-monaco to resolve its monaco-editor import correctly
      "monaco-editor/esm/vs/editor/editor.api.js": path.resolve(
        __dirname,
        "node_modules/monaco-editor/esm/vs/editor/editor.api.js",
      ),
    },
  },
  optimizeDeps: {
    include: ["monaco-editor", "y-monaco", "yjs"],
  },

  server: {
    watch: {
      usePolling: true,
    },

    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
});
