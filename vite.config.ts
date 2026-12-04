import { readdirSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { buildVersion, serviceWorkerSource } from "./src/offline/service-worker";

/** Writes `sw.js`, which caches every built file so the installed app runs offline. */
function offline(): Plugin {
  return {
    name: "scribblecade-offline",
    apply: "build",
    generateBundle(_options, bundle) {
      // The built files and the public folder (icons, manifest), but not the
      // license file, which nobody needs offline.
      const files = [...Object.keys(bundle), ...readdirSync("public")]
        .filter((file) => file !== "index.html" && !file.endsWith(".md"))
        // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy from filter
        .sort();
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: serviceWorkerSource(files, buildVersion(files)),
      });
    },
  };
}

export default defineConfig({
  // Relative base so the build works from a GitHub Pages project path.
  base: "./",
  plugins: [offline()],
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
