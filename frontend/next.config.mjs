const backend = process.env.BACKEND_URL ?? "http://localhost:4000";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The API is proxied through the Next.js server so the browser sees one origin:
  // the httpOnly refresh cookie works without any cross-site cookie settings.
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/uploads/:path*", destination: `${backend}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
