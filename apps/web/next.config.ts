import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Old routes from before the Tilscan design.
  async redirects() {
    return [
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
