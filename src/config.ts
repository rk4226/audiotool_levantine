// App credentials for the Audiotool Nexus API.
//
// The client ID is NOT a secret and is meant to be hardcoded in the frontend.
export const CLIENT_ID = "d77b065c-0476-4889-9aa0-6331aa588406"

// The OAuth scope we request. We need write access to build the arrangement.
export const SCOPE = "project:write"

// Registered return / redirect URL for the app, as configured in the Audiotool
// developer dashboard (https://developer.audiotool.com/applications).
//
// The redirect URL passed to audiotool() must EXACTLY match one of the redirect
// URIs registered for the app. We resolve it as follows:
//   1. VITE_REDIRECT_URL env var, if provided (handy for deployments), else
//   2. the current origin (so it works wherever the app is actually served).
//
// The app has the following return URL registered:
//   https://192.136.22.6
//
// For local development you should additionally register
//   http://127.0.0.1:5173/
// as a redirect URI in the developer dashboard, since the Vite dev server runs
// there (see vite.config.ts).
const PROVIDED_RETURN_URL = "https://192.136.22.6"

function resolveRedirectUrl(): string {
  const fromEnv = import.meta.env.VITE_REDIRECT_URL as string | undefined
  if (fromEnv && fromEnv.length > 0) return fromEnv

  // Use the current origin so the redirect matches wherever we are served.
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin + "/"
  }

  return PROVIDED_RETURN_URL
}

export const REDIRECT_URL = resolveRedirectUrl()
