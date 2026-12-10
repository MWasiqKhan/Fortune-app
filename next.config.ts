import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page in this app is user-specific (dashboards, books, credits),
  // so we render on each request instead of using Cache Components.
  cacheComponents: false,
  serverExternalPackages: ["@prisma/client", "bcryptjs", "pdfkit"],
  // Book fonts are read from disk when building PDFs — make sure Vercel ships them.
  outputFileTracingIncludes: {
    "/api/books/*/publish": ["./assets/fonts/**"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
