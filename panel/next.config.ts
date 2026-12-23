import type { NextConfig } from "next";

const ayar: NextConfig = {
  // Ajv şemaları ve PDF metin çıkarıcı (unpdf) çalışma anında Node ile yüklenir (paketlenmez).
  serverExternalPackages: ["ajv", "ajv-formats", "unpdf"],
  poweredByHeader: false,
};

export default ayar;
