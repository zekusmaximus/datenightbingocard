/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { buildManifest } from "./api/_lib/manifest";

/**
 * Serves the functions in /api during `vite dev`, the way Vercel serves them in
 * production, so session recovery and the install manifest can be exercised locally.
 */
function localApi(): Plugin {
  return {
    name: "local-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
        const match = /^\/api\/([a-z][a-z0-9-]*)$/.exec(url.pathname);
        if (!match) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${match[1]}.ts`);
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (typeof value === "string") headers.set(key, value);
            else if (Array.isArray(value)) headers.set(key, value.join(", "));
          }
          const hasBody = req.method !== "GET" && req.method !== "HEAD";
          const response: Response = await mod.default.fetch(
            new Request(url, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }),
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    localApi(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: "autoUpdate",
      // The app registers the worker itself (src/pwa.ts) so it can reload onto new builds.
      injectRegister: false,
      includeAssets: ["favicon.ico", "favicon.svg", "robots.txt", "icons/*.png", "sw-takeover.js"],
      manifest: buildManifest("/"),
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        // The PDF engine is large and rarely used: fetch it on demand instead of at install.
        globIgnores: ["**/memory-book-pdf-*.js"],
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // Take over as soon as a new build is installed. The plugin only sets these itself
        // when it also injects the registration script, which this app does by hand.
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ["/sw-takeover.js"],
        runtimeCaching: [
          {
            // Photos. The signed URL changes every time it is issued, so the cache is keyed
            // on the path alone: a photo downloads once per phone and then works offline.
            urlPattern: ({ url }) => url.pathname.startsWith("/storage/v1/object/sign/"),
            handler: "CacheFirst",
            options: {
              cacheName: "photos",
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
              plugins: [
                {
                  cacheKeyWillBeUsed: async ({ request }) => {
                    const u = new URL(request.url);
                    u.search = "";
                    return u.href;
                  },
                },
              ],
            },
          },
          {
            // Code that is loaded on demand (the PDF engine).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: {
              cacheName: "lazy-assets",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@react-pdf") || id.includes("pdfkit") || id.includes("fontkit") || id.includes("yoga-layout")) {
            return undefined; // stays with the lazily imported memory-book chunk
          }
          if (id.includes("@supabase")) return "supabase";
          if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/") || id.includes("scheduler")) {
            return "react";
          }
          return undefined;
        },
      },
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
}));
