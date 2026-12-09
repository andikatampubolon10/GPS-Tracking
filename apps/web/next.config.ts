import path from "node:path";
import type { NextConfig } from "next";

/** Build Docker memakai output standalone (hanya file yang dibutuhkan server) agar image kecil. */
const standalone = process.env.NEXT_STANDALONE === "1";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  ...(standalone && {
    output: "standalone",
    // Monorepo: telusuri dependensi dari root repo, bukan hanya apps/web.
    outputFileTracingRoot: path.join(__dirname, "../.."),
  }),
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
