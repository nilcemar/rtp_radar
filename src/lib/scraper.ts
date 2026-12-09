import * as cheerio from "cheerio";
import { PROVIDER_CATALOG } from "./config";
import type {
  BetRanges,
  BetTier,
  ComparedGame,
  ProviderKey,
  RadarConfig,
  RadarResponse,
  ScrapedGame,
  SiteGameSnapshot,
  SiteScrapeStat,
} from "./types";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const PROVIDER_LABELS: Record<ProviderKey, string> = {
  pg: "PG Soft",
  pragmatic: "Pragmatic Play",
  tada: "Tada / Jili",
  cp: "CP / Outros",
};

interface CacheEntry {
  key: string;
  data: RadarResponse;
  expiresAt: number;
}

const scrapeCache = new Map<string, CacheEntry>();

export function invalidateScrapeCache(): void {
  scrapeCache.clear();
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

function discoverProviderUrls(
  html: string,
  baseUrl: string
): Partial<Record<ProviderKey, string>> {
  const found: Partial<Record<ProviderKey, string>> = {};
  if (!html) return found;

  const $ = cheerio.load(html);
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;

    const resolved = resolveUrl(baseUrl, href);
    if (!resolved.startsWith(new URL(baseUrl).origin)) return;

    if (!found.pg && /(?:pg-soft|pgsoft|category=pg)/i.test(href)) {
      found.pg = resolved;
    } else if (!found.pragmatic && /pragmatic|pragmaticplay/i.test(href)) {
      found.pragmatic = resolved;
    } else if (!found.tada && /tada|jili/i.test(href)) {
      found.tada = resolved;
    } else if (
      !found.cp &&
      /(?:^|\/|\?category=)(?:cp|cp-games|cpgames|cp-slot)/i.test(href)
    ) {
      found.cp = resolved;
    }
  });

  return found;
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
  sourceSiteId: string,
  providerKey: ProviderKey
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
          provider: PROVIDER_LABELS[providerKey],
          providerKey,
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
  sourceSiteId: string,
  providerKey: ProviderKey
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
      provider: PROVIDER_LABELS[providerKey],
      providerKey,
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
      provider: PROVIDER_LABELS[providerKey],
      providerKey,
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

function parseGamesFromHtml(
  html: string,
  url: string,
  sourceSiteId: string,
  providerKey: ProviderKey
): ScrapedGame[] {
  const flight = extractNextFlightGames(html, url, sourceSiteId, providerKey);
  if (flight.length > 0) return flight;
  return extractDomGames(html, url, sourceSiteId, providerKey);
}

async function fetchHtml(
  url: string,
  timeoutMs = 15000
): Promise<{ html?: string; error?: string }> {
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
      return { error: `HTTP ${res.status} ao acessar ${url}` };
    }

    return { html: await res.text() };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    return { error: `Falha ao coletar ${url}: ${message}` };
  }
}

export async function scrapeSite(
  url: string,
  sourceSiteId: string,
  providerKey: ProviderKey = "pg",
  timeoutMs = 15000
): Promise<{ games: ScrapedGame[]; html?: string; error?: string }> {
  const fetched = await fetchHtml(url, timeoutMs);
  if (!fetched.html) {
    return { games: [], error: fetched.error };
  }

  const games = parseGamesFromHtml(
    fetched.html,
    url,
    sourceSiteId,
    providerKey
  );
  if (games.length === 0) {
    return {
      games: [],
      html: fetched.html,
      error: `Nenhum jogo encontrado na estrutura HTML de ${url}`,
    };
  }

  return { games, html: fetched.html };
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
  forceRefresh = false,
  providerFilter: ProviderKey | "all" = "all"
): Promise<RadarResponse> {
  const activeSites = config.sites.filter(
    (s) => s.active && s.url.trim().length > 0
  );

  const enabledProviders: ProviderKey[] =
    config.enabledProviders && config.enabledProviders.length > 0
      ? config.enabledProviders
      : ["pg"];

  const providersToFetch: ProviderKey[] =
    providerFilter === "all" ? enabledProviders : [providerFilter];

  const cacheKey = JSON.stringify({
    targetRtp: config.targetRtp,
    maxGames: config.maxGames,
    comparisonMode: config.comparisonMode,
    showDonateButton: config.showDonateButton,
    showCasasSuggestions: config.showCasasSuggestions,
    casas: config.casas,
    providerFilter,
    enabledProviders,
    sites: activeSites.map((s) => ({
      id: s.id,
      label: s.label,
      url: s.url,
      providerUrls: s.providerUrls,
    })),
  });

  const now = new Date();
  const cached = scrapeCache.get(cacheKey);
  if (!forceRefresh && cached && now.getTime() < cached.expiresAt) {
    return cached.data;
  }

  // 1. Fetch base URL HTML for each active site (for auto-discovering provider URLs + default PG)
  const baseFetches = await Promise.all(
    activeSites.map(async (site) => ({
      site,
      baseFetch: await fetchHtml(site.url, 15000),
    }))
  );

  const discoveredBySite = new Map<
    string,
    Partial<Record<ProviderKey, string>>
  >();
  const siteErrors = new Map<string, string | undefined>();

  for (const { site, baseFetch } of baseFetches) {
    if (baseFetch.html) {
      discoveredBySite.set(
        site.id,
        discoverProviderUrls(baseFetch.html, site.url)
      );
    } else if (baseFetch.error) {
      siteErrors.set(site.id, baseFetch.error);
    }
  }

  // 2. Scrape each (site, provider) combination in parallel
  const providerScrapes: Array<{
    siteId: string;
    providerKey: ProviderKey;
    targetUrl: string;
    games: ScrapedGame[];
    initialCount: number;
  }> = [];

  await Promise.all(
    baseFetches.flatMap(({ site, baseFetch }) =>
      providersToFetch.map(async (providerKey) => {
        const discovered = discoveredBySite.get(site.id) || {};
        const explicitUrl = site.providerUrls?.[providerKey]?.trim();
        const targetUrl =
          explicitUrl ||
          discovered[providerKey] ||
          (providerKey === "pg" ? site.url : "");

        if (!targetUrl) return;

        let games: ScrapedGame[] = [];
        if (targetUrl === site.url && baseFetch.html) {
          games = parseGamesFromHtml(
            baseFetch.html,
            targetUrl,
            site.id,
            providerKey
          );
        } else {
          const res = await scrapeSite(targetUrl, site.id, providerKey, 15000);
          games = res.games;
        }

        providerScrapes.push({
          siteId: site.id,
          providerKey,
          targetUrl,
          games,
          initialCount: games.length,
        });
      })
    )
  );

  // Build maps per (siteId + providerKey)
  const mapsBySiteProvider = new Map<string, Map<string, ScrapedGame>>();
  const targetUrlBySiteProvider = new Map<
    string,
    { url: string; initialCount: number }
  >();
  const topKeysBySiteProvider = new Map<string, Set<string>>();
  const allCandidateKeys = new Set<string>();
  const totalCountBySite = new Map<string, number>();

  for (const entry of providerScrapes) {
    const spKey = `${entry.siteId}::${entry.providerKey}`;
    const gameMap = new Map<string, ScrapedGame>();
    for (const g of entry.games) {
      const existing = gameMap.get(g.normalizedName);
      if (!existing || g.rtp > existing.rtp) {
        gameMap.set(g.normalizedName, g);
      }
    }
    mapsBySiteProvider.set(spKey, gameMap);
    targetUrlBySiteProvider.set(spKey, {
      url: entry.targetUrl,
      initialCount: entry.initialCount,
    });
    totalCountBySite.set(
      entry.siteId,
      (totalCountBySite.get(entry.siteId) || 0) + gameMap.size
    );

    const topN = [...gameMap.values()]
      .sort((a, b) => b.rtp - a.rtp)
      .slice(0, config.maxGames);
    const topSet = new Set(
      topN.map((g) => `${entry.providerKey}::${g.normalizedName}`)
    );
    topKeysBySiteProvider.set(spKey, topSet);

    for (const cKey of topSet) {
      allCandidateKeys.add(cKey);
    }
  }

  if (config.comparisonMode === "both_above_target") {
    for (const [spKey, gameMap] of mapsBySiteProvider.entries()) {
      const providerKey = spKey.split("::")[1] as ProviderKey;
      for (const normName of gameMap.keys()) {
        allCandidateKeys.add(`${providerKey}::${normName}`);
      }
    }
  }

  // 3. Cross-site ?q= lookup effort for paginated sites (<= 50 games on initial load)
  const lookupTasks: Array<{
    siteId: string;
    providerKey: ProviderKey;
    targetUrl: string;
    gameName: string;
  }> = [];

  for (const candidateKey of allCandidateKeys) {
    const [providerKey, normName] = candidateKey.split("::") as [
      ProviderKey,
      string,
    ];
    let displayName = "";
    for (const site of activeSites) {
      const found = mapsBySiteProvider
        .get(`${site.id}::${providerKey}`)
        ?.get(normName);
      if (found) {
        displayName = found.name;
        break;
      }
    }
    if (!displayName) continue;

    for (const site of activeSites) {
      const spKey = `${site.id}::${providerKey}`;
      const meta = targetUrlBySiteProvider.get(spKey);
      if (!meta || meta.initialCount === 0 || meta.initialCount > 50) continue;
      if (!mapsBySiteProvider.get(spKey)?.has(normName)) {
        lookupTasks.push({
          siteId: site.id,
          providerKey,
          targetUrl: meta.url,
          gameName: displayName,
        });
      }
    }
  }

  for (let i = 0; i < lookupTasks.length; i += 8) {
    const batch = lookupTasks.slice(i, i + 8);
    await Promise.all(
      batch.map(async (task) => {
        try {
          const searchUrl = new URL(task.targetUrl);
          searchUrl.searchParams.set("q", task.gameName);
          const res = await scrapeSite(
            searchUrl.toString(),
            task.siteId,
            task.providerKey,
            8000
          );
          const gameMap = mapsBySiteProvider.get(
            `${task.siteId}::${task.providerKey}`
          );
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

  // 4. Build ComparedGame list
  const compared: ComparedGame[] = [];

  for (const candidateKey of allCandidateKeys) {
    const [providerKey, normName] = candidateKey.split("::") as [
      ProviderKey,
      string,
    ];
    const siteSnapshots: Record<string, SiteGameSnapshot | null> = {};
    const siteIdsInTop: string[] = [];
    let listedCount = 0;
    let aboveTargetCount = 0;
    const rtps: number[] = [];

    let bestName = "";
    const imageUrls: string[] = [];
    let bestIcon: string | undefined;
    let bestColor: string | undefined;
    let primaryBetSnapshot: SiteGameSnapshot | null = null;
    let bestBetOverall = null as ComparedGame["bestBetOverall"];

    for (const site of activeSites) {
      const spKey = `${site.id}::${providerKey}`;
      const g = mapsBySiteProvider.get(spKey)?.get(normName) || null;
      if (g) {
        const snap = toSnapshot(g);
        siteSnapshots[site.id] = snap;
        listedCount++;
        rtps.push(g.rtp);
        if (g.rtp >= config.targetRtp) aboveTargetCount++;

        if (!bestName) bestName = g.name;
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

      if (topKeysBySiteProvider.get(spKey)?.has(candidateKey)) {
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
      id: candidateKey,
      name: bestName || normName,
      provider: PROVIDER_LABELS[providerKey],
      providerKey,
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
      ? config.maxGames * providersToFetch.length
      : config.maxGames * Math.max(1, activeSites.length) * providersToFetch.length;

  const siteStats: SiteScrapeStat[] = activeSites.map((site) => ({
    id: site.id,
    label: site.label,
    url: site.url,
    totalCount: totalCountBySite.get(site.id) || 0,
    error: siteErrors.get(site.id),
  }));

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
    activeProvider: providerFilter,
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
      enabledProviders: PROVIDER_CATALOG.filter((p) =>
        enabledProviders.includes(p.key)
      ),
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

  scrapeCache.set(cacheKey, {
    key: cacheKey,
    data: response,
    expiresAt: nextSyncDate.getTime(),
  });

  return response;
}
