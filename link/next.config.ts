import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/TCPN/:code",
        destination: "/:code",
      },
      {
        source: "/tcpn/:code",
        destination: "/:code",
      },
    ];
  },
};

export default nextConfig;
