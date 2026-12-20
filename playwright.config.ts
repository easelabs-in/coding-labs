import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  webServer: {
    command:
      "wrangler dev --local --persist-to .wrangler/test --port 8789 --inspector-port 9239",
    port: 8789,
    env: { WRANGLER_HIDE_BANNER: "true" },
  },
});
