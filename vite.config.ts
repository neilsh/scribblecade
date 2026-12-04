import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative base so the build works from a GitHub Pages project path.
  base: "./",
  build: {
    // Ship bundled dependencies' licenses with the site. Not under .vite/,
    // because the Pages upload leaves out hidden folders.
    license: { fileName: "third-party-licenses.md" },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/main.ts"],
      reporter: ["text", "html"],
    },
  },
});
