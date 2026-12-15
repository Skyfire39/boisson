import type { NextConfig } from "next";

// Version de chaque build : le service worker est réenregistré à chaque
// déploiement, ce qui remet à jour la copie hors ligne de toutes les pages.
process.env.NEXT_PUBLIC_VERSION_APP ??= Date.now().toString(36);

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
