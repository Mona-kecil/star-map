import { defineConfig } from "vite-plus";

// Astro owns dev and build. Vite+ formats, lints, type checks and runs the unit tests.
export default defineConfig({
  fmt: {
    ignorePatterns: [
      "dist/**",
      "private/**",
      "src/data/**",
      "pnpm-lock.yaml",
      "worker-configuration.d.ts",
    ],
  },
  lint: { ignorePatterns: ["dist/**", "private/**", "prototype/**", "worker-configuration.d.ts"] },
  test: { include: ["test/unit/**/*.test.ts"] },
});
