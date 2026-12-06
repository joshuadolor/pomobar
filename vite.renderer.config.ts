import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Standalone renderer dev server used for UI work and screenshots.
// `npm run ui` serves the mock-bridge build at http://127.0.0.1:5199.
export default defineConfig({
  root: "src/renderer",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@renderer": resolve("src/renderer/src"),
      "@shared": resolve("src/shared"),
      "@domain": resolve("src/domain"),
    },
  },
  server: {
    port: 5199,
    strictPort: true,
  },
});
