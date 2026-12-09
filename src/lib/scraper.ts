import * as cheerio from "cheerio";
import type {
  BetRanges,
  BetTier,
  ComparedGame,
  RadarConfig,
  RadarResponse,
  ScrapedGame,
  SiteGameSnapshot,
  SiteScrapeStat,
} from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

interface CacheEntry {
  key: string;
  data: RadarResponse;
  expiresAt: number;
}

let scrapeCache: CacheEntry | null = null;

export function invalidateScrapeCache(): void {
  scrapeCache = null;
}

export function normalizeGameName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`´":!.,\-_()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeBestBet(
  minima?: number,
  padrao?: number,
  maxima?: number
): BetTier | null {
  const entries: Array<{ tier: BetTier; val: number }> = [];
  if (typeof minima === "number" && Number.isFinite(minima)) {
    entries.push({ tier: "minima", val: minima });
  }
  if (typeof padrao === "number" && Number.isFinite(padrao)) {
    entries.push({ tier: "padrao", val: padrao });
  }
  if (typeof maxima === "number" && Number.isFinite(maxima)) {
    entries.push({ tier: "maxima", val: maxima });
  }
  if (entries.length === 0) return null;
  entries.sort((a, b) => b.val - a.val);
  if (entries[0].val <= 0) return null;
  return entries[0].tier;
}

function buildBetRangesFromArray(bets?: string[]): BetRanges | undefined {
  if (!Array.isArray(bets) || bets.length === 0) return undefined;
  const total = bets.length;
  const minEnd = Math.max(1, Math.floor(total * 0.25));
  const padEnd = Math.max(minEnd + 1, Math.floor(total * 0.55));

  const minSlice = bets.slice(0, minEnd);
  const padSlice = bets.slice(minEnd, padEnd);
  const maxSlice = bets.slice(padEnd);

  const minima =
    minSlice.length > 1
      ? `Mínima R$ ${minSlice[0]} a R$ ${minSlice[minSlice.length - 1]}`
      : `Mínima R$ ${minSlice[0]}`;
  const padrao =
    padSlice.length > 1
      ? `Padrão R$ ${padSlice[0]} a R$ ${padSlice[padSlice.length - 1]}`
      : padSlice.length === 1
        ? `Padrão R$ ${padSlice[0]}`
        : "Padrão —";
  const maxima =
    maxSlice.length > 0
      ? `Máxima acima de R$ ${maxSlice[0]}`
      : `Máxima R$ ${bets[bets.length - 1]}`;

  return {
    minima,
    padrao,
    maxima,
    bonus: minSlice[0] || bets[0],
    conexao: minSlice[Math.min(2, minSlice.length - 1)] || bets[0],
    extra: minSlice[Math.min(1, minSlice.length - 1)] || bets[0],
    padraoValues:
      padSlice.length >= 2
        ? [padSlice[0], padSlice[Math.floor(padSlice.length / 2)]]
        : padSlice.length === 1
          ? [padSlice[0]]
          : undefined,
    maximaValue: maxSlice[0] || bets[bets.length - 1],
  };
}

function resolveUrl(baseUrl: string, maybeRelative?: string): string {
  if (!maybeRelative) return "";
  try {
    return new URL(maybeRelative, baseUrl).toString();
  } catch {
    return maybeRelative;
  }
}

interface NextInitialGame {
  id?: number;
  nomeJogo?: string;
  categoriaJogo?: string;
  imageUrl?: string;
  iconUrl?: string;
  colorBgGame?: string;
  porcentagem?: number;
  minima?: number;
  padrao?: number;
  maxima?: number;
  bets?: string[];
  updatedAt?: string;
}

function extractNextFlightGames(
  html: string,
  baseUrl: string,
  sourceSiteId: string
): ScrapedGame[] {
  const games: ScrapedGame[] = [];
  const nextFRegex = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let match: RegExpExecArray | null;

  while ((match = nextFRegex.exec(html)) !== null) {
    const rawChunk = match[1];
    if (
      !rawChunk.includes("initialGames") &&
      !rawChunk.includes("nomeJogo")
    ) {
      continue;
    }

    try {
      const unescaped = JSON.parse(`"${rawChunk}"`) as string;
      const keyIdx =
        unescaped.indexOf('"initialGames":') !== -1
          ? unescaped.indexOf('"initialGames":')
          : unescaped.indexOf('"games":');
      if (keyIdx === -1) continue;
      const arrStart = unescaped.indexOf("[", keyIdx);
      if (arrStart === -1) continue;

      let depth = 0;
      let arrEnd = arrStart;
      let inString = false;
      let escaped = false;

      for (let i = arrStart; i < unescaped.length; i++) {
        const ch = unescaped[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (inString) continue;
        if (ch === "[") depth++;
        else if (ch === "]") {
          depth--;
          if (depth === 0) {
            arrEnd = i + 1;
            break;
          }
        }
      }

      const parsed = JSON.parse(
        unescaped.slice(arrStart, arrEnd)
      ) as NextInitialGame[];
      for (const item of parsed) {
        if (!item.nomeJogo || typeof item.porcentagem !== "number") continue;
        const minima = typeof item.minima === "number" ? item.minima : undefined;
        const padrao = typeof item.padrao === "number" ? item.padrao : undefined;
        const maxima = typeof item.maxima === "number" ? item.maxima : undefined;

        games.push({
          name: item.nomeJogo.trim(),
          normalizedName: normalizeGameName(item.nomeJogo),
          provider: item.categoriaJogo?.trim() || "PG",
          imageUrl: resolveUrl(baseUrl, item.imageUrl),
          iconUrl: item.iconUrl ? resolveUrl(baseUrl, item.iconUrl) : undefined,
          colorBgGame: item.colorBgGame,
          rtp: item.porcentagem,
          minima,
          padrao,
          maxima,
          bestBet: computeBestBet(minima, padrao, maxima),
          bets: Array.isArray(item.bets) ? item.bets : undefined,
          betRanges: buildBetRangesFromArray(item.bets),
          updatedAt: item.updatedAt,
          sourceSiteId,
        });
      }
    } catch {
      // Fall through to DOM parser
    }
  }

  return games;
}

function extractDomGames(
  html: string,
  baseUrl: string,
  sourceSiteId: string
): ScrapedGame[] {
  const $ = cheerio.load(html);
  const games: ScrapedGame[] = [];
  const seen = new Set<string>();

  // Pattern A: card grid with [data-percent] attributes
  $("[data-percent]").each((_, el) => {
    const percentRaw = $(el).attr("data-percent");
    const rtp = Number(percentRaw);
    if (!Number.isFinite(rtp)) return;

    const card = $(el).closest(".card, .items");
    const titleEl = card.find(".title b, .box-title b, h6, h5").first();
    const preferredImg = card
      .find("img.card-img, .img-wrapper img, picture img")
      .first();
    const imgEl =
      preferredImg.length > 0 ? preferredImg : card.find("img").last();
    const name = (titleEl.text() || imgEl.attr("alt") || "").trim();
    if (!name) return;

    const norm = normalizeGameName(name);
    if (seen.has(norm)) return;
    seen.add(norm);

    const imgSrc =
      imgEl.attr("src") ||
      imgEl.attr("data-src") ||
      imgEl.attr("data-lazy-src") ||
      card.find("picture source").first().attr("srcset")?.split(/\s+/)[0] ||
      "";
    games.push({
      name,
      normalizedName: norm,
      provider: "PG Soft",
      imageUrl: resolveUrl(baseUrl, imgSrc),
      rtp,
      sourceSiteId,
    });
  });

  if (games.length > 0) return games;

  // Pattern B: generic card fallback (Distribuição / RTP + Aposta Mínima/Padrão/Máxima)
  $(".gameContent").each((_, el) => {
    const container = $(el).parent();
    const text = container.text();
    const distMatch = text.match(/(?:Distribuição|RTP):\s*(\d+)\s*%/i);
    if (!distMatch) return;

    const name =
      $(el).find("span.font-bold").first().text().trim() ||
      container.find("img[alt]").first().attr("alt")?.trim() ||
      "";
    if (!name) return;

    const norm = normalizeGameName(name);
    if (seen.has(norm)) return;
    seen.add(norm);

    const minMatch = text.match(/Aposta\s+M[ií]nima:\s*(\d+)\s*%/i);
    const padMatch = text.match(/Aposta\s+Padr[aã]o:\s*(\d+)\s*%/i);
    const maxMatch = text.match(/Aposta\s+M[aá]xima:\s*(\d+)\s*%/i);

    const minima = minMatch ? Number(minMatch[1]) : undefined;
    const padrao = padMatch ? Number(padMatch[1]) : undefined;
    const maxima = maxMatch ? Number(maxMatch[1]) : undefined;

    const imgs = container.find("img");
    const bannerSrc = imgs.eq(0).attr("src") || "";
    const iconSrc = imgs.eq(1).attr("src") || "";

    games.push({
      name,
      normalizedName: norm,
      provider: "PG",
      imageUrl: resolveUrl(baseUrl, bannerSrc),
      iconUrl: iconSrc ? resolveUrl(baseUrl, iconSrc) : undefined,
      rtp: Number(distMatch[1]),
      minima,
      padrao,
      maxima,
      bestBet: computeBestBet(minima, padrao, maxima),
      sourceSiteId,
    });
  });

  return games;
}

export async function scrapeSite(
  url: string,
  sourceSiteId: string,
  timeoutMs = 15000
): Promise<{ games: ScrapedGame[]; error?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        "Cache-Control": "no-cache",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return { games: [], error: `HTTP ${res.status} ao acessar ${url}` };
    }

    const html = await res.text();
    let games = extractNextFlightGames(html, url, sourceSiteId);
    if (games.length === 0) {
      games = extractDomGames(html, url, sourceSiteId);
    }

    if (games.length === 0) {
      return {
        games: [],
        error: `Nenhum jogo encontrado na estrutura HTML de ${url}`,
      };
    }

    return { games };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    return { games: [], error: `Falha ao coletar ${url}: ${message}` };
  }
}

export function getNextSyncDate(
  now: Date,
  refreshIntervalMinutes: number,
  syncAtMinutes: number[]
): Date {
  const interval = Math.max(1, refreshIntervalMinutes);
  const next = new Date(now.getTime());
  next.setSeconds(5, 0);

  if (
    interval === 5 &&
    syncAtMinutes.includes(0) &&
    syncAtMinutes.includes(5)
  ) {
    const currentMin = now.getMinutes();
    const currentSec = now.getSeconds();
    let nextSlot = Math.floor(currentMin / 5) * 5;
    if (nextSlot < currentMin || (nextSlot === currentMin && currentSec >= 5)) {
      nextSlot += 5;
    }
    if (nextSlot >= 60) {
      next.setHours(next.getHours() + 1);
      next.setMinutes(nextSlot - 60);
    } else {
      next.setMinutes(nextSlot);
    }
    return next;
  }

  return new Date(now.getTime() + interval * 60 * 1000);
}

function toSnapshot(g: ScrapedGame): SiteGameSnapshot {
  return {
    rtp: g.rtp,
    minima: g.minima,
    padrao: g.padrao,
    maxima: g.maxima,
    bestBet: g.bestBet,
    betRanges: g.betRanges,
    bets: g.bets,
    updatedAt: g.updatedAt,
  };
}

export async function getRadarData(
  config: RadarConfig,
  forceRefresh = false
): Promise<RadarResponse> {
  const activeSites = config.sites.filter(
    (s) => s.active && s.url.trim().length > 0
  );

  const cacheKey = JSON.stringify({
    targetRtp: config.targetRtp,
    maxGames: config.maxGames,
    comparisonMode: config.comparisonMode,
    showDonateButton: config.showDonateButton,
    showCasasSuggestions: config.showCasasSuggestions,
    casas: config.casas,
    sites: activeSites.map((s) => ({ id: s.id, label: s.label, url: s.url })),
  });

  const now = new Date();
  if (
    !forceRefresh &&
    scrapeCache &&
    scrapeCache.key === cacheKey &&
    now.getTime() < scrapeCache.expiresAt
  ) {
    return scrapeCache.data;
  }

  const scrapeResults = await Promise.all(
    activeSites.map(async (site) => ({
      site,
      res: await scrapeSite(site.url, site.id),
    }))
  );

  const siteStats: SiteScrapeStat[] = scrapeResults.map(({ site, res }) => ({
    id: site.id,
    label: site.label,
    url: site.url,
    totalCount: res.games.length,
    error: res.error,
  }));

  const mapsBySite = new Map<string, Map<string, ScrapedGame>>();
  const topKeysBySite = new Map<string, Set<string>>();
  const allCandidateKeys = new Set<string>();

  for (const { site, res } of scrapeResults) {
    const gameMap = new Map<string, ScrapedGame>();
    for (const g of res.games) {
      const existing = gameMap.get(g.normalizedName);
      if (!existing || g.rtp > existing.rtp) {
        gameMap.set(g.normalizedName, g);
      }
    }
    mapsBySite.set(site.id, gameMap);

    const topN = [...gameMap.values()]
      .sort((a, b) => b.rtp - a.rtp)
      .slice(0, config.maxGames);
    const topSet = new Set(topN.map((g) => g.normalizedName));
    topKeysBySite.set(site.id, topSet);

    for (const key of topSet) {
      allCandidateKeys.add(key);
    }
  }

  // If mode is both_above_target, consider all keys from all sites
  if (config.comparisonMode === "both_above_target") {
    for (const gameMap of mapsBySite.values()) {
      for (const key of gameMap.keys()) {
        allCandidateKeys.add(key);
      }
    }
  }

  // Cross-site lookup effort: for any candidate game missing on a paginated site
  // (sites returning > 0 and <= 50 games on initial load), try ?q=<gameName>
  const lookupTasks: Array<{
    siteId: string;
    siteUrl: string;
    gameName: string;
  }> = [];

  for (const key of allCandidateKeys) {
    let displayName = "";
    for (const gameMap of mapsBySite.values()) {
      const found = gameMap.get(key);
      if (found) {
        displayName = found.name;
        break;
      }
    }
    if (!displayName) continue;

    for (const { site, res } of scrapeResults) {
      if (res.games.length === 0 || res.games.length > 50) continue;
      if (!mapsBySite.get(site.id)?.has(key)) {
        lookupTasks.push({
          siteId: site.id,
          siteUrl: site.url,
          gameName: displayName,
        });
      }
    }
  }

  // Run targeted lookups in batches of 8 to avoid overwhelming remote servers
  for (let i = 0; i < lookupTasks.length; i += 8) {
    const batch = lookupTasks.slice(i, i + 8);
    await Promise.all(
      batch.map(async (task) => {
        try {
          const searchUrl = new URL(task.siteUrl);
          searchUrl.searchParams.set("q", task.gameName);
          const res = await scrapeSite(searchUrl.toString(), task.siteId, 8000);
          const gameMap = mapsBySite.get(task.siteId);
          if (!gameMap) return;
          for (const g of res.games) {
            const existing = gameMap.get(g.normalizedName);
            if (!existing || g.rtp > existing.rtp) {
              gameMap.set(g.normalizedName, g);
            }
          }
        } catch {
          // ignore individual lookup errors
        }
      })
    );
  }

  const compared: ComparedGame[] = [];

  for (const key of allCandidateKeys) {
    const siteSnapshots: Record<string, SiteGameSnapshot | null> = {};
    const siteIdsInTop: string[] = [];
    let listedCount = 0;
    let aboveTargetCount = 0;
    const rtps: number[] = [];

    let bestName = "";
    let bestProvider = "PG Soft";
    const imageUrls: string[] = [];
    let bestIcon: string | undefined;
    let bestColor: string | undefined;
    let primaryBetSnapshot: SiteGameSnapshot | null = null;
    let bestBetOverall = null as ComparedGame["bestBetOverall"];

    for (const site of activeSites) {
      const g = mapsBySite.get(site.id)?.get(key) || null;
      if (g) {
        const snap = toSnapshot(g);
        siteSnapshots[site.id] = snap;
        listedCount++;
        rtps.push(g.rtp);
        if (g.rtp >= config.targetRtp) aboveTargetCount++;

        if (!bestName) bestName = g.name;
        if (g.provider && bestProvider === "PG Soft") bestProvider = g.provider;
        if (g.imageUrl && !imageUrls.includes(g.imageUrl)) {
          imageUrls.push(g.imageUrl);
        }
        if (!bestIcon && g.iconUrl) bestIcon = g.iconUrl;
        if (!bestColor && g.colorBgGame) bestColor = g.colorBgGame;

        if (
          !primaryBetSnapshot &&
          (snap.minima !== undefined ||
            snap.padrao !== undefined ||
            snap.maxima !== undefined ||
            snap.betRanges !== undefined)
        ) {
          primaryBetSnapshot = snap;
        }
        if (!bestBetOverall && g.bestBet) {
          bestBetOverall = g.bestBet;
        }
      } else {
        siteSnapshots[site.id] = null;
      }

      if (topKeysBySite.get(site.id)?.has(key)) {
        siteIdsInTop.push(site.id);
      }
    }

    if (listedCount === 0) continue;

    const allSitesAbove =
      activeSites.length > 0 &&
      listedCount === activeSites.length &&
      aboveTargetCount === activeSites.length;

    if (config.comparisonMode === "both_above_target" && !allSitesAbove) {
      continue;
    }

    const maxRtp = Math.max(...rtps);
    const avgRtp = Number(
      (rtps.reduce((acc, v) => acc + v, 0) / rtps.length).toFixed(1)
    );

    compared.push({
      id: key,
      name: bestName || key,
      provider: bestProvider,
      imageUrl: imageUrls[0] || "",
      imageUrls,
      iconUrl: bestIcon,
      colorBgGame: bestColor,
      sites: siteSnapshots,
      siteIdsInTop,
      listedCount,
      aboveTargetCount,
      bothAboveTarget: allSitesAbove,
      maxRtp,
      avgRtp,
      bestBetOverall,
      primaryBetSnapshot,
    });
  }

  compared.sort((a, b) => {
    if (b.bothAboveTarget !== a.bothAboveTarget) {
      return Number(b.bothAboveTarget) - Number(a.bothAboveTarget);
    }
    if (b.listedCount !== a.listedCount) {
      return b.listedCount - a.listedCount;
    }
    if (b.aboveTargetCount !== a.aboveTargetCount) {
      return b.aboveTargetCount - a.aboveTargetCount;
    }
    if (b.siteIdsInTop.length !== a.siteIdsInTop.length) {
      return b.siteIdsInTop.length - a.siteIdsInTop.length;
    }
    if (b.maxRtp !== a.maxRtp) return b.maxRtp - a.maxRtp;
    return b.avgRtp - a.avgRtp;
  });

  const maxOutput =
    config.comparisonMode === "both_above_target"
      ? config.maxGames
      : config.maxGames * Math.max(1, activeSites.length);

  const nextSyncDate = getNextSyncDate(
    now,
    config.refreshIntervalMinutes,
    config.syncAtMinutes
  );

  const response: RadarResponse = {
    games: compared.slice(0, maxOutput),
    allMatchedCount: compared.length,
    siteStats,
    lastUpdated: now.toISOString(),
    nextSyncAt: nextSyncDate.toISOString(),
    configSummary: {
      targetRtp: config.targetRtp,
      maxGames: config.maxGames,
      refreshIntervalMinutes: config.refreshIntervalMinutes,
      syncAtMinutes: config.syncAtMinutes,
      sites: activeSites.map((s) => ({
        id: s.id,
        label: s.label,
        url: s.url,
      })),
      comparisonMode: config.comparisonMode,
      activeCasasCount: config.casas.filter((c) => c.active && c.url).length,
      showDonateButton: config.showDonateButton,
      showCasasSuggestions: config.showCasasSuggestions,
      suggestedCasas: config.showCasasSuggestions
        ? config.casas
            .filter((c) => c.active && c.url.trim().length > 0)
            .map((c) => ({
              id: c.id,
              name: c.name,
              url: c.url,
              logoUrl: c.logoUrl || undefined,
            }))
        : [],
    },
  };

  scrapeCache = {
    key: cacheKey,
    data: response,
    expiresAt: nextSyncDate.getTime(),
  };

  return response;
}
