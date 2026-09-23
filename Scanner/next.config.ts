import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    const backendUrl = process.env.NODE_ENV === "development"
      ? "http://127.0.0.1:9000"
      : (process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_URL || "https://postgresbackend.vercel.app");
    return [
      {
        source: "/backend/:path*",
        destination: `${backendUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
