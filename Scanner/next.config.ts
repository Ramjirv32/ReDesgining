import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_URL || "https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io"}/:path*`,
      },
    ];
  },
};

export default nextConfig;
