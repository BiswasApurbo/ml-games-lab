import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    testTimeout: 20_000, // some tests play whole levels, which is slow on a busy machine environment: "node", include: ["src/**/*.test.ts"] },
});
