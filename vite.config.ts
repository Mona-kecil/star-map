import { defineConfig } from "vite-plus";

const ignorePatterns = [
  "dist/**",
  "private/**",
  "prototype/**",
  "src/data/**",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
];

// Astro owns dev and build. Vite+ formats, lints and runs the unit tests.
export default defineConfig({
  fmt: { ignorePatterns, printWidth: 120 },
  lint: { ignorePatterns },
  test: { include: ["test/unit/**/*.test.ts"] },
});
