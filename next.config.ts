import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // exceljs e nodemailer usam módulos do Node; ficam fora do empacotamento.
  serverExternalPackages: ["exceljs", "nodemailer"],
  // Notas, contratos e extratos são enviados por ações do servidor (limite da Vercel: 4,5 MB).
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
