import fs from "node:fs/promises";
import path from "node:path";
import type { RadarConfig, SiteConfig } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");

export const DEFAULT_SITES: SiteConfig[] = [
  {
    id: "site-1",
    label: "Site 1",
    url: "",
    active: false,
  },
  {
    id: "site-2",
    label: "Site 2",
    url: "",
    active: false,
  },
  {
    id: "site-3",
    label: "Site 3",
    url: "",
    active: false,
  },
  {
    id: "site-4",
    label: "Site 4",
    url: "",
    active: false,
  },
];

export const DEFAULT_CONFIG: RadarConfig = {
  targetRtp: 96,
  maxGames: 10,
  refreshIntervalMinutes: 5,
  syncAtMinutes: [0, 5],
  sites: DEFAULT_SITES,
  comparisonMode: "site1_plus_site2",
  adminPassword: process.env.ADMIN_PASSWORD || "admin123",
  casas: [
    {
      id: "casa-1",
      name: "Casa Principal (Exemplo)",
      url: "https://exemplo-casa-1.com/?ref=seu-codigo",
      active: true,
    },
  ],
};

interface LegacyConfigShape extends Partial<RadarConfig> {
  site1Url?: string;
  site2Url?: string;
}

export async function getConfig(): Promise<RadarConfig> {
  try {
    const raw = await fs.readFile(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as LegacyConfigShape;

    let sites: SiteConfig[] = DEFAULT_SITES;
    if (Array.isArray(parsed.sites) && parsed.sites.length > 0) {
      sites = parsed.sites;
    } else if (parsed.site1Url || parsed.site2Url) {
      sites = [
        {
          id: "site-1",
          label: "Site 1",
          url: parsed.site1Url || DEFAULT_SITES[0].url,
          active: true,
        },
        {
          id: "site-2",
          label: "Site 2",
          url: parsed.site2Url || DEFAULT_SITES[1].url,
          active: true,
        },
        DEFAULT_SITES[2],
        DEFAULT_SITES[3],
      ];
    }

    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      sites,
      syncAtMinutes:
        Array.isArray(parsed.syncAtMinutes) && parsed.syncAtMinutes.length > 0
          ? parsed.syncAtMinutes
          : DEFAULT_CONFIG.syncAtMinutes,
      casas: Array.isArray(parsed.casas) ? parsed.casas : DEFAULT_CONFIG.casas,
    };
  } catch {
    await saveConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }
}

export async function saveConfig(nextConfig: RadarConfig): Promise<RadarConfig> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const sanitizedSites: SiteConfig[] =
    Array.isArray(nextConfig.sites) && nextConfig.sites.length > 0
      ? nextConfig.sites
          .filter((s) => s && typeof s.label === "string")
          .map((s, idx) => ({
            id: s.id || `site-${idx + 1}`,
            label: s.label.trim() || `Site ${idx + 1}`,
            url: (s.url || "").trim(),
            active: Boolean(s.active) && (s.url || "").trim().length > 0,
          }))
      : DEFAULT_SITES;

  const sanitized: RadarConfig = {
    targetRtp: Number.isFinite(nextConfig.targetRtp)
      ? Math.min(100, Math.max(1, Number(nextConfig.targetRtp)))
      : DEFAULT_CONFIG.targetRtp,
    maxGames: Number.isFinite(nextConfig.maxGames)
      ? Math.min(100, Math.max(1, Math.round(Number(nextConfig.maxGames))))
      : DEFAULT_CONFIG.maxGames,
    refreshIntervalMinutes: Number.isFinite(nextConfig.refreshIntervalMinutes)
      ? Math.min(
          60,
          Math.max(1, Math.round(Number(nextConfig.refreshIntervalMinutes)))
        )
      : DEFAULT_CONFIG.refreshIntervalMinutes,
    syncAtMinutes:
      Array.isArray(nextConfig.syncAtMinutes) &&
      nextConfig.syncAtMinutes.length > 0
        ? nextConfig.syncAtMinutes
            .map((m) => Number(m))
            .filter((m) => Number.isInteger(m) && m >= 0 && m <= 59)
        : DEFAULT_CONFIG.syncAtMinutes,
    sites: sanitizedSites,
    comparisonMode:
      nextConfig.comparisonMode === "both_above_target"
        ? "both_above_target"
        : "site1_plus_site2",
    adminPassword:
      typeof nextConfig.adminPassword === "string" &&
      nextConfig.adminPassword.trim().length > 0
        ? nextConfig.adminPassword.trim()
        : DEFAULT_CONFIG.adminPassword,
    casas: Array.isArray(nextConfig.casas)
      ? nextConfig.casas
          .filter(
            (c) => c && typeof c.name === "string" && typeof c.url === "string"
          )
          .map((c, idx) => ({
            id: c.id || `casa-${Date.now()}-${idx}`,
            name: c.name.trim(),
            url: c.url.trim(),
            active: Boolean(c.active),
          }))
      : [],
  };

  await fs.writeFile(CONFIG_PATH, JSON.stringify(sanitized, null, 2), "utf8");
  return sanitized;
}
