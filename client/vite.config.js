/*
 * ─────────────────────────────────────────────────────────
 * 🚨 ERP SHUT DOWN 🚨
 * The Classgrid ERP is shut down and will never work or be worked on again.
 * The org admin dashboard and every dashboard other than chat.classgrid.in and the
 * super admin dashboard are banned, and so is all ERP backend code.
 * Any issue or bug in the ERP or the org admin dashboard is banned too: do not look
 * for it, report it or fix it.
 * Do not build, fix, test or talk about ERP features. Only chat.classgrid.in and the
 * super admin dashboard are live.
 * ─────────────────────────────────────────────────────────
 */
// CLASSGRID USES CLOUDFLARE USAGE TO CALCULATE TOKENS, NOT GPT-TOKENIZER (WHICH IS ONLY A FALLBACK)
/*
 * ─────────────────────────────────────────────────────────
 * 🚨 CRITICAL AI AND SYSTEM RULES 🚨
 * 1. NEVER DELETE ANY ENVIRONMENT VARIABLES.
 * 2. LOCALHOST TESTING IS STRICTLY BANNED. NO AI WILL EVER TRY TO WORK LOCALLY.
 * 3. THIS REPO IS PRODUCTION-FIRST. DO NOT TOUCH OR REMOVE KEYS.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 NAMING CONVENTION RULE 🚨
 * 1. "CLASSGRID PLATFORM" is strictly the REPO NAME.
 * 2. chat.classgrid.in (Classgrid AI) is the actual PRODUCT. The ERP is shut down.
 * 3. NEVER use "Classgrid Platform" anywhere in the frontend UI or user-facing text.
 * ─────────────────────────────────────────────────────────
 */

/*
 * ─────────────────────────────────────────────────────────
 * 🚨 HOSTING & ARCHITECTURE RULE 🚨
 * 1. BACKEND IS HOSTED ON AWS EC2 AT API.CLASSGRID.IN
 * 2. FRONTEND IS HOSTED ON VERCEL
 * ─────────────────────────────────────────────────────────
 */
import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// The website run on this computer (vite dev, a browser at localhost) is the website: its requests to the server say
// so (Origin: https://chat.classgrid.in), as the real site's do. The server tells the website from the desktop app by
// that origin (server/src/utils/client-app.js) and gives each its own chats. With localhost's origin the local website
// was taken for the desktop app: it listed the desktop app's chats, and a message sent from it went into them (owner,
// 2026-12-03: "online conversation chat is being shown on desktop app"). Not when the dev build is the desktop app's.
const websiteOrigin = process.env.VITE_DESKTOP === "1" ? undefined : { origin: "https://chat.classgrid.in" };

// https://vite.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react()],
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src")
    }
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      // `npm run dev` sets CG_DEV_BACKEND to the local backend; plain `dev:client` keeps the live one
      "/api": {
        target: process.env.CG_DEV_BACKEND || "https://api.classgrid.in",
        changeOrigin: true,
        // The live server's login cookie is for .classgrid.in: keep it for localhost when testing against it
        cookieDomainRewrite: { "*": "" },
        headers: websiteOrigin
      },
      "/socket.io": {
        target: process.env.CG_DEV_BACKEND || "https://api.classgrid.in",
        changeOrigin: true,
        ws: true,
        headers: websiteOrigin
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-ui': ['lucide-react', 'framer-motion'],
          'vendor-charts': ['recharts'],
          'vendor-utils': ['date-fns', 'clsx', 'tailwind-merge', 'axios', '@tanstack/react-query', '@tanstack/react-table']
        }
      }
    }
  }
});
