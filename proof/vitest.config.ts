import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  test: { include: ["proof/*.ai.ts"], environment: "node", testTimeout: 86_400_000, fileParallelism: false },
});
