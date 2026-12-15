import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const INITIAL_VISITS_BASE = 99; // First visit becomes 100
const LOCAL_VISITS_PATH = path.join(process.cwd(), "data", "visits.json");
const TMP_VISITS_PATH = path.join(os.tmpdir(), "rtp-radar-visits.json");

let memoryVisits = 0;

function getRedisCreds(): { url: string; token: string } | null {
  const clean = (u: string) => u.trim().replace(/\/+$/, "");
  const directUrl =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const directToken =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (directUrl && directToken) {
    return { url: clean(directUrl), token: directToken.trim() };
  }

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

async function readLocalVisits(): Promise<number> {
  for (const filePath of [LOCAL_VISITS_PATH, TMP_VISITS_PATH]) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, "utf8");
      const parsed = JSON.parse(raw) as { count?: number };
      if (typeof parsed.count === "number" && Number.isFinite(parsed.count)) {
        return parsed.count;
      }
    } catch {
      // try next path
    }
  }
  return memoryVisits;
}

async function writeLocalVisits(count: number): Promise<void> {
  memoryVisits = count;
  const payload = JSON.stringify({ count });
  if (!process.env.VERCEL) {
    try {
      await fs.mkdir(path.dirname(LOCAL_VISITS_PATH), { recursive: true });
      await fs.writeFile(LOCAL_VISITS_PATH, payload, "utf8");
      return;
    } catch {
      // fallback to /tmp
    }
  }
  try {
    await fs.writeFile(TMP_VISITS_PATH, payload, "utf8");
  } catch {
    // keep in memory
  }
}

export async function getVisitsCount(): Promise<number> {
  const redis = getRedisCreds();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/rtp_radar_visits`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | number | null };
        const n = Number(json.result ?? 0);
        if (Number.isFinite(n)) {
          return INITIAL_VISITS_BASE + Math.max(1, n);
        }
      }
    } catch {
      // fallback
    }
  }

  const localCount = await readLocalVisits();
  return INITIAL_VISITS_BASE + Math.max(1, localCount);
}

export async function incrementVisitsCount(): Promise<number> {
  const redis = getRedisCreds();
  if (redis) {
    try {
      const res = await fetch(redis.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["INCR", "rtp_radar_visits"]),
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: number };
        if (typeof json.result === "number" && Number.isFinite(json.result)) {
          return INITIAL_VISITS_BASE + json.result;
        }
      }
    } catch {
      // fallback
    }
  }

  const current = await readLocalVisits();
  const next = current + 1;
  await writeLocalVisits(next);
  return INITIAL_VISITS_BASE + next;
}

export async function setVisitsCount(totalVisits: number): Promise<number> {
  const safeTotal = Math.max(100, Math.round(Number(totalVisits) || 100));
  const rawCount = safeTotal - INITIAL_VISITS_BASE;

  const redis = getRedisCreds();
  if (redis) {
    try {
      await fetch(redis.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redis.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["SET", "rtp_radar_visits", String(rawCount)]),
      });
    } catch (err) {
      console.error("Redis SET visits error:", err);
    }
  }

  await writeLocalVisits(rawCount);
  return INITIAL_VISITS_BASE + rawCount;
}
