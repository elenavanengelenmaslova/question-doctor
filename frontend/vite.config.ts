import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The browser only ever talks to /api on its own origin. In dev, Vite proxies /api to the local
// signing proxy (server/local.ts); in Amplify, the Node.js adapter routes /api to the same server.
export default defineConfig({
  plugins: [react()],
  // Amplify Gen 3 sets these for the build of an app with a backend. Both are public by design
  // (backend URL + publishable key); nothing that grants service_role is ever inlined.
  define: {
    "import.meta.env.AMPLIFY_BACKEND_URL": JSON.stringify(process.env.AMPLIFY_BACKEND_URL ?? ""),
    "import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY": JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
    ),
  },
  // No server.port: `aws amplifygen3 local run` passes the dev server a free port (first free from
  // 5173, reusing this project's last one while it is free) with --strictPort, and trusts that
  // origin. A pinned port clashes with other projects' dev servers and stops this one.
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
  test: {
    globals: true,
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}", "server/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    css: false,
  },
});
