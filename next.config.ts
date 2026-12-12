import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Internal admin tool: every page is dynamic, so Cache Components is left off.
  serverExternalPackages: ["pg", "mqtt"],
  experimental: {
    // Firmware uploads pass through the login check (proxy); allow large .bin files.
    proxyClientMaxBodySize: "64mb",
  },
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
