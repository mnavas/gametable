/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  images: { unoptimized: true },
  // One address for everything: the page, the server (/api) and its live connection. So a
  // phone or a TV only has to reach one port. Fixed when the app is built.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_INTERNAL_URL || "http://api:8000"}/:path*` }];
  },
};

module.exports = nextConfig;
