import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

if (process.env.NODE_ENV === "development") {
  const preview = process.env.NEXT_PUBLIC_OS_PREVIEW ?? "http://127.0.0.1:3002";
  nextConfig.rewrites = async () => [
    { source: "/autonomi-os", destination: `${preview}/autonomi-os/` },
    { source: "/autonomi-os/:path*", destination: `${preview}/autonomi-os/:path*` },
  ];
}

export default nextConfig;
