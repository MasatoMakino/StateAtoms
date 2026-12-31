import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    // The DevContainer mounts these paths read-only.
    ignorePatterns: [
      ".devcontainer/**",
      ".github/**",
      ".claude/**",
      ".vscode/**",
      "CLAUDE.md",
      "AGENTS.md",
    ],
  },
  lint: {
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error",
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    options: { typeAware: true, typeCheck: true },
  },
});
