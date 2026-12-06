import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@domain": resolve("src/domain"),
      "@application": resolve("src/application"),
      "@shared": resolve("src/shared"),
      "@adapters": resolve("src/adapters"),
    },
  },
});
