import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Old routes from before the Tilscan design. "/" becomes the landing page later.
  async redirects() {
    return [
      { source: "/", destination: "/app", permanent: false },
      { source: "/pay", destination: "/app/scan", permanent: false },
      { source: "/rules", destination: "/app/limits", permanent: false },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
