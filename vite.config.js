import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  cacheDir: ".vite-cache",
  server: {
    watch: {
      ignored: [
        "**/.chrome-*/**",
        "**/.mysql-*/**",
        "**/docs/**",
        "**/server/data/**",
      ],
    },
    proxy: {
      "/admin-api": { target: "http://127.0.0.1:8787", changeOrigin: false },
    },
  },
  optimizeDeps: {
    include: ["react-router-dom"],
  },
  assetsInclude: ["**/*.JPG", "**/*.jpg", "**/*.PNG", "**/*.png", "**/*.gif"],
});
