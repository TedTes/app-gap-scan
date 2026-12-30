import type { NextConfig } from "next";

const config: NextConfig = {
  // Type-checking runs separately (npm run typecheck, TypeScript 7), not inside next build.
  typescript: { ignoreBuildErrors: true },
  // Node-only libraries used by the server code; load them from node_modules instead of bundling.
  serverExternalPackages: ["google-play-scraper", "postgres"],
  poweredByHeader: false,
};
export default config;
