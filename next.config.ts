import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pin the project root so a stray package-lock.json in a parent folder
  // (e.g. C:\Users\<you>) is not mistaken for the workspace root.
  turbopack: { root: process.cwd() },
};

export default nextConfig;
