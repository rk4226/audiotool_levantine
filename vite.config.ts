import { defineConfig } from "vite"

// The Audiotool OAuth flow requires the dev server to run on a host that is
// registered as a redirect URI for the app. We run on 127.0.0.1:5173 (rather
// than "localhost") because that is what the Audiotool docs recommend for local
// development. See src/config.ts for how the redirect URL is resolved.
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
})
