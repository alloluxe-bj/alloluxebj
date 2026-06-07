import process from "node:process";

// Server-only config.
export function getServerConfig() {
  return { nodeEnv: process.env.NODE_ENV };
}

// Authoritative TV supplier price table (admin only — never sent to assistant/livreur).
export function getTvSupplierPriceServer(dimension: string, model: string): number {
  if (dimension === '32"' && model === "LED") return 50000;
  if (dimension === '32"' && model === "SMART") return 55000;
  if (dimension === '45"' && model === "LED") return 75000;
  if (dimension === '45"' && model === "SMART") return 80000;
  if (dimension === '50"' && model === "SMART") return 90000;
  return 0;
}
