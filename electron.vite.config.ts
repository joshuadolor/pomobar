import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const domainAlias = {
  "@shared": resolve("src/shared"),
  "@domain": resolve("src/domain"),
  "@application": resolve("src/application"),
  "@adapters": resolve("src/adapters"),
};

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: domainAlias },
    build: {
      rollupOptions: {
        input: resolve("src/main/index.ts"),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { "@shared": resolve("src/shared") } },
    build: {
      rollupOptions: {
        input: resolve("src/preload/index.ts"),
      },
    },
  },
  renderer: {
    root: "src/renderer",
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@renderer": resolve("src/renderer/src"),
        "@shared": resolve("src/shared"),
        "@domain": resolve("src/domain"),
      },
    },
    build: {
      rollupOptions: {
        input: "src/renderer/index.html",
      },
    },
  },
});
