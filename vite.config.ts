import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    svgr({
      svgrOptions: {
        icon: true,
        // This will transform your SVG to a React component
        exportType: "named",
        namedExport: "ReactComponent",
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Animation is used only after authentication; keep it out of the
        // login/application bootstrap chunk so first paint downloads less JS.
        manualChunks: {
          motion: ["motion"],
        },
      },
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    hmr: process.env.DISABLE_HMR !== "true",
    watch: process.env.DISABLE_HMR === "true" ? null : {},
    // Quick Cloudflare tunnels mint a fresh random *.trycloudflare.com
    // subdomain every run — the leading "." matches any of them.
    // ".lvh.me" is a public wildcard that resolves to 127.0.0.1. Distinct
    // subdomains give distinct cookie origins, which is the only way to hold
    // several logged-in sessions at once locally — cookies ignore the port.
    allowedHosts: [".trycloudflare.com", ".lvh.me"],
  },
});
