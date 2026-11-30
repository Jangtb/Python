import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/unit/stubs/empty.ts"),
      "cloudflare:workers": path.resolve(import.meta.dirname, "tests/unit/stubs/cloudflare-workers.ts"),
    },
  },
  test: { environment: "node", include: ["tests/unit/**/*.test.ts"], fileParallelism: false },
});
