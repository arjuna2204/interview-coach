import type { NextConfig } from "next";

import { BASE_PATH } from "./lib/paths";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  poweredByHeader: false,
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
