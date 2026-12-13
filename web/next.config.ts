import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Con NEXT_PUBLIC_API_URL vacío, el front llama a /api en su mismo dominio y Next se lo pasa al backend local.
  // Así una sola URL pública (por ejemplo, un túnel) sirve la app sin exponer el backend.
  // La consulta por radicado vive en la pestaña "Personas" del ingreso.
  async redirects() {
    return [{ source: "/consulta", destination: "/?vista=personas", permanent: false }];
  },
  async rewrites() {
    return [{ source: "/api/:ruta*", destination: `${process.env.API_INTERNA ?? "http://localhost:3001"}/api/:ruta*` }];
  },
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
