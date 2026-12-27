import { defineConfig } from "astro/config";

// Every page is static. The Worker in src/worker answers /api.
export default defineConfig({
  site: "https://skyrewind.monosodiums.com",
  devToolbar: { enabled: false },
});
