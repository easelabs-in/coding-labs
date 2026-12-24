import { copyFileSync, mkdirSync } from "node:fs";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [
    {
      name: "local-python",
      apply: "build",
      writeBundle() {
        mkdirSync("dist/python", { recursive: true });
        for (const file of [
          "pyodide.mjs",
          "pyodide.asm.mjs",
          "pyodide.asm.wasm",
          "python_stdlib.zip",
          "pyodide-lock.json",
        ])
          copyFileSync("node_modules/pyodide/" + file, "dist/python/" + file);
      },
    },
  ],
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // The entire UI runs in the browser.
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          warning.message.includes("use client")
        )
          return;
        warn(warning);
      },
    },
  },
});
