import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_URL || "https://go-backend.itzrvm2337.workers.dev"}/:path*`,
      },
    ];
  },
};

export default nextConfig;
