import type { NextConfig } from "next";

const ayar: NextConfig = {
  // Ajv şemaları çalışma anında Node ile yüklenir (paketlenmez).
  serverExternalPackages: ["ajv", "ajv-formats"],
  poweredByHeader: false,
};

export default ayar;
