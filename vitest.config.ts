import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    coverage: {
      provider: "istanbul",
      reporter: ["text", "lcov", "json-summary", "json"],
      reportOnFailure: true,
      include: ["src/**/*.ts"],
    },
  },
});
