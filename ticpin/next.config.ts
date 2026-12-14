import type { NextConfig } from "next";
import path from "path";
import withBundleAnalyzer from "@next/bundle-analyzer";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.5", "192.168.1.*", "192.168.0.*", "localhost:3000", "127.0.0.1:3000", "localhost:3002", "127.0.0.1:3002", "10.218.216.181", "10.218.216.181:3002", "10.218.216.*", "192.168.122.*"],
  typescript: {
    ignoreBuildErrors: false,
  },

  turbopack: {
    root: path.resolve(__dirname),
  },

  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || "https://postgresbackend.vercel.app"
          }/:path*`,
      },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*\\.(avif|gif|ico|jpg|jpeg|png|svg|webp|pdf|txt|xlsx|ttf|otf|woff|woff2)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      // App Links / Universal Links association files must be JSON, unredirected
      // and publicly readable. `public/.well-known` supplies the content; these
      // headers make Next serve the extension-less AASA file with the right type.
      {
        source: "/.well-known/assetlinks.json",
        headers: [
          { key: "Content-Type", value: "application/json" },
          { key: "Cache-Control", value: "public, max-age=300" },
        ],
      },
      {
        source: "/.well-known/apple-app-site-association",
        headers: [
          { key: "Content-Type", value: "application/json" },
          { key: "Cache-Control", value: "public, max-age=300" },
        ],
      },
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "source.unsplash.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "placehold.co",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "flagcdn.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.pexels.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.picjumbo.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "picjumbo.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "commotion-backed-vibes.ngrok-free.dev",
        pathname: "/**",
      },
    ],
  },
};

const configWithBundleAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

export default configWithBundleAnalyzer(nextConfig);
