import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  async rewrites() {
    return { fallback: [{ source: "/:slug([a-z0-9][a-z0-9-]{1,38}[a-z0-9])", destination: "/s/:slug" }] };
  },
};

export default nextConfig;
