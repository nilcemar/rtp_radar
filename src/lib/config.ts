import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ProviderKey, RadarConfig, SiteConfig } from "./types";

export const PROVIDER_CATALOG: Array<{ key: ProviderKey; label: string }> = [
  { key: "pg", label: "PG Soft" },
  { key: "pragmatic", label: "Pragmatic Play" },
  { key: "tada", label: "Tada / Jili" },
  { key: "cp", label: "CP / Outros" },
];

const VALID_PROVIDER_KEYS = new Set<ProviderKey>(["pg", "pragmatic", "tada", "cp"]);

const LOCAL_DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_CONFIG_PATH = path.join(LOCAL_DATA_DIR, "config.json");
const TMP_CONFIG_PATH = path.join(os.tmpdir(), "rtp-radar-config.json");

let memoryConfig: RadarConfig | null = null;
let lastWriteError: string | null = null;

export function getLastWriteError(): string | null {
  return lastWriteError;
}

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
  enabledProviders: ["pg", "pragmatic", "tada"],
  comparisonMode: "site1_plus_site2",
  adminPassword: process.env.ADMIN_PASSWORD || "admin123",
  showDonateButton: true,
  showCasasSuggestions: true,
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

function getRedisRestCreds(): { url: string; token: string } | null {
  const clean = (u: string) => u.trim().replace(/\/+$/, "");
  const directUrl =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const directToken =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (directUrl && directToken) {
    return { url: clean(directUrl), token: directToken.trim() };
  }

  // Support prefixed Vercel Marketplace Redis/KV variables (e.g. MYAPP_REST_API_URL)
  for (const [key, val] of Object.entries(process.env)) {
    if (!val) continue;
    if (key.endsWith("_REST_API_URL")) {
      const tokenKey = key.replace(/_REST_API_URL$/, "_REST_API_TOKEN");
      const token = process.env[tokenKey];
      if (token) return { url: clean(val), token: token.trim() };
    }
    if (key.endsWith("_REDIS_REST_URL")) {
      const tokenKey = key.replace(/_REDIS_REST_URL$/, "_REDIS_REST_TOKEN");
      const token = process.env[tokenKey];
      if (token) return { url: clean(val), token: token.trim() };
    }
  }
  return null;
}

export function getStorageMode(): "redis" | "local_file" | "tmp_memory" {
  if (getRedisRestCreds()) return "redis";
  if (!process.env.VERCEL) return "local_file";
  return "tmp_memory";
}

function hydrateConfig(parsed: LegacyConfigShape): RadarConfig {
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

  const enabledProviders =
    Array.isArray(parsed.enabledProviders) && parsed.enabledProviders.length > 0
      ? parsed.enabledProviders.filter((k): k is ProviderKey =>
          VALID_PROVIDER_KEYS.has(k as ProviderKey)
        )
      : DEFAULT_CONFIG.enabledProviders;

  return {
    ...DEFAULT_CONFIG,
    ...parsed,
    adminPassword:
      parsed.adminPassword || process.env.ADMIN_PASSWORD || "admin123",
    sites,
    enabledProviders:
      enabledProviders.length > 0
        ? enabledProviders
        : DEFAULT_CONFIG.enabledProviders,
    syncAtMinutes:
      Array.isArray(parsed.syncAtMinutes) && parsed.syncAtMinutes.length > 0
        ? parsed.syncAtMinutes
        : DEFAULT_CONFIG.syncAtMinutes,
    casas: Array.isArray(parsed.casas) ? parsed.casas : DEFAULT_CONFIG.casas,
  };
}

function sanitizeProviderUrls(
  raw?: Partial<Record<ProviderKey, string>>
): Partial<Record<ProviderKey, string>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Partial<Record<ProviderKey, string>> = {};
  for (const key of VALID_PROVIDER_KEYS) {
    const val = raw[key];
    if (typeof val === "string" && val.trim().length > 0) {
      out[key] = val.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeConfig(nextConfig: RadarConfig): RadarConfig {
  const sanitizedSites: SiteConfig[] =
    Array.isArray(nextConfig.sites) && nextConfig.sites.length > 0
      ? nextConfig.sites
          .filter((s) => s && typeof s.label === "string")
          .map((s, idx) => ({
            id: s.id || `site-${idx + 1}`,
            label: s.label.trim() || `Site ${idx + 1}`,
            url: (s.url || "").trim(),
            active: Boolean(s.active) && (s.url || "").trim().length > 0,
            providerUrls: sanitizeProviderUrls(s.providerUrls),
          }))
      : DEFAULT_SITES;

  const sanitizedProviders = Array.isArray(nextConfig.enabledProviders)
    ? nextConfig.enabledProviders.filter((k): k is ProviderKey =>
        VALID_PROVIDER_KEYS.has(k as ProviderKey)
      )
    : DEFAULT_CONFIG.enabledProviders;

  return {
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
    enabledProviders:
      sanitizedProviders.length > 0
        ? sanitizedProviders
        : DEFAULT_CONFIG.enabledProviders,
    comparisonMode:
      nextConfig.comparisonMode === "both_above_target"
        ? "both_above_target"
        : "site1_plus_site2",
    adminPassword:
      typeof nextConfig.adminPassword === "string" &&
      nextConfig.adminPassword.trim().length > 0
        ? nextConfig.adminPassword.trim()
        : DEFAULT_CONFIG.adminPassword,
    showDonateButton:
      typeof nextConfig.showDonateButton === "boolean"
        ? nextConfig.showDonateButton
        : DEFAULT_CONFIG.showDonateButton,
    showCasasSuggestions:
      typeof nextConfig.showCasasSuggestions === "boolean"
        ? nextConfig.showCasasSuggestions
        : DEFAULT_CONFIG.showCasasSuggestions,
    casas: Array.isArray(nextConfig.casas)
      ? nextConfig.casas
          .filter(
            (c) => c && typeof c.name === "string" && typeof c.url === "string"
          )
          .map((c, idx) => ({
            id: c.id || `casa-${Date.now()}-${idx}`,
            name: c.name.trim(),
            url: c.url.trim(),
            logoUrl: typeof c.logoUrl === "string" ? c.logoUrl.trim() : "",
            active: Boolean(c.active),
          }))
      : [],
  };
}

export async function getConfig(): Promise<RadarConfig> {
  // 1. Optional Upstash/Vercel KV REST store
  const redis = getRedisRestCreds();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/rtp_radar_config`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json.result) {
          let parsed: unknown = JSON.parse(json.result);
          if (typeof parsed === "string") {
            parsed = JSON.parse(parsed);
          }
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            const hydrated = hydrateConfig(parsed as LegacyConfigShape);
            memoryConfig = hydrated;
            return hydrated;
          }
        }
        // Key genuinely does not exist yet in Redis -> initialize once
        if (json.result === null) {
          return await saveConfig(DEFAULT_CONFIG);
        }
      }
      // If Redis returned an error status, never overwrite it with defaults
      return memoryConfig || DEFAULT_CONFIG;
    } catch {
      // If Redis had a transient network error, never overwrite it with defaults
      return memoryConfig || DEFAULT_CONFIG;
    }
  }

  // 2. Local data/config.json or /tmp fallback on read-only filesystems (Vercel)
  for (const filePath of [LOCAL_CONFIG_PATH, TMP_CONFIG_PATH]) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, "utf8");
      const parsed = JSON.parse(raw) as LegacyConfigShape;
      const hydrated = hydrateConfig(parsed);
      memoryConfig = hydrated;
      return hydrated;
    } catch {
      // Try next path
    }
  }

  if (memoryConfig) return memoryConfig;

  try {
    return await saveConfig(DEFAULT_CONFIG);
  } catch {
    memoryConfig = DEFAULT_CONFIG;
    return DEFAULT_CONFIG;
  }
}

export async function saveConfig(nextConfig: RadarConfig): Promise<RadarConfig> {
  const sanitized = sanitizeConfig(nextConfig);
  memoryConfig = sanitized;

  // 1. Save to Upstash/Vercel KV if configured
  const redis = getRedisRestCreds();
  if (redis) {
    try {
      const res = await fetch(redis.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["SET", "rtp_radar_config", JSON.stringify(sanitized)]),
      });
      if (!res.ok) {
        console.error("Redis SET failed:", res.status, await res.text());
      }
    } catch (err) {
      console.error("Redis SET error:", err);
    }
  }

  // 2. Save to local data/config.json, falling back to /tmp on read-only FS (Vercel)
  lastWriteError = null;
  if (!process.env.VERCEL) {
    try {
      await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
      await fs.writeFile(
        LOCAL_CONFIG_PATH,
        JSON.stringify(sanitized, null, 2),
        "utf8"
      );
      return sanitized;
    } catch (err) {
      lastWriteError =
        err instanceof Error ? err.message : "Erro ao gravar data/config.json";
      console.error("Failed to write LOCAL_CONFIG_PATH:", lastWriteError);
    }
  }

  try {
    await fs.writeFile(
      TMP_CONFIG_PATH,
      JSON.stringify(sanitized, null, 2),
      "utf8"
    );
  } catch {
    // Keep in memoryConfig
  }

  return sanitized;
}
