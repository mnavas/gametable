/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  images: { unoptimized: true },
  // What passes through to the server: Next cuts it at 10 MB and gives up after 30 s,
  // too little for a big map or an adventure. The server has its own limits.
  experimental: { proxyClientMaxBodySize: "600mb", proxyTimeout: 300_000 },
  // One address for everything: the page, the server (/api) and its live connection. So a
  // phone or a TV only has to reach one port. Fixed when the app is built.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_INTERNAL_URL || "http://api:8000"}/:path*` }];
  },
};

module.exports = nextConfig;
