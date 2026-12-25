import type { NextConfig } from "next";

const config: NextConfig = {
  // Both database drivers load native or WASM files, so they must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // schema.sql and the dataset are read from disk at runtime.
  outputFileTracingIncludes: { "/**": ["./src/db/schema.sql", "./data/*.json"] },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default config;
