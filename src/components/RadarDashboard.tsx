"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Clock,
  Eye,
  ExternalLink,
  Filter,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { SlotCard } from "./SlotCard";
import type {
  BetTier,
  ComparisonMode,
  ProviderKey,
  RadarResponse,
} from "@/lib/types";

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RadarDashboard() {
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Local UI filters
  const [search, setSearch] = useState("");
  const [providerFilter, setProviderFilter] = useState<"all" | ProviderKey>("all");
  const [betFilter, setBetFilter] = useState<"all" | BetTier>("all");
  const [matchFilter, setMatchFilter] = useState<"all" | "both" | "favorites">("all");
  const [sortBy, setSortBy] = useState<
    "dist_sites_rtp" | "default" | "avg_desc" | "max_desc" | "listed_desc" | "name_asc"
  >("dist_sites_rtp");
  const [rtpOverride, setRtpOverride] = useState<number | null>(null);
  const [modeOverride, setModeOverride] = useState<ComparisonMode | null>(null);

  // Favorites persisted in localStorage
  const [favorites, setFavorites] = useState<string[]>([]);
  const [countdown, setCountdown] = useState<string>("--:--");
  const [visits, setVisits] = useState<number | null>(null);
  const [toast, setToast] = useState<{ type: "info" | "error"; text: string } | null>(null);
  const [playingGame, setPlayingGame] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("rtp_radar_favorites");
        if (saved) setFavorites(JSON.parse(saved) as string[]);
      } catch {
        // ignore storage errors
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/visits", { method: "POST", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { count?: number } | null) => {
        if (active && typeof json?.count === "number") {
          setVisits(json.count);
        }
      })
      .catch(() => {
        // ignore visit counter errors
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((type: "info" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const fetchRadar = useCallback(
    async (force = false) => {
      try {
        if (force) setRefreshing(true);
        else if (!data) setLoading(true);
        setError(null);

        const params = new URLSearchParams();
        if (force) params.set("force", "1");
        if (rtpOverride !== null) params.set("targetRtp", String(rtpOverride));
        if (modeOverride !== null) params.set("mode", modeOverride);
        if (providerFilter !== "all") params.set("provider", providerFilter);

        const res = await fetch(`/api/radar?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Erro HTTP ${res.status}`);
        }
        const json = (await res.json()) as RadarResponse;
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Erro ao carregar dados do radar."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [data, modeOverride, providerFilter, rtpOverride]
  );

  // Initial fetch & refetch when overrides change
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (rtpOverride !== null) params.set("targetRtp", String(rtpOverride));
    if (modeOverride !== null) params.set("mode", modeOverride);
    if (providerFilter !== "all") params.set("provider", providerFilter);

    fetch(`/api/radar?${params.toString()}`, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`Erro HTTP ${res.status}`);
        return res.json() as Promise<RadarResponse>;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Erro ao carregar dados do radar."
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [modeOverride, providerFilter, rtpOverride]);

  // Countdown & automatic sync aligned to nextSyncAt (:00 / :05)
  useEffect(() => {
    if (!data?.nextSyncAt) return;
    const targetMs = new Date(data.nextSyncAt).getTime();

    const tick = () => {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        setCountdown("00:00");
        fetchRadar(true);
      } else {
        setCountdown(formatCountdown(diff));
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data?.nextSyncAt, fetchRadar]);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      try {
        localStorage.setItem("rtp_radar_favorites", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handlePlay = useCallback(
    async (gameName: string) => {
      try {
        setPlayingGame(true);
        const res = await fetch("/api/play", { cache: "no-store" });
        const json = (await res.json()) as {
          url?: string;
          name?: string;
          error?: string;
        };

        if (!res.ok || !json.url) {
          showToast(
            "error",
            json.error || "Configure pelo menos uma casa ativa na Área Admin."
          );
          return;
        }

        showToast(
          "info",
          `Abrindo ${gameName} na casa sorteada: ${json.name || "Parceira"}`
        );
        window.open(json.url, "_blank", "noopener,noreferrer");
      } catch {
        showToast("error", "Erro ao sortear casa de apostas.");
      } finally {
        setPlayingGame(false);
      }
    },
    [showToast]
  );

  const effectiveTargetRtp =
    rtpOverride ?? data?.configSummary.targetRtp ?? 96;
  const effectiveMode =
    modeOverride ?? data?.configSummary.comparisonMode ?? "site1_plus_site2";

  const filteredGames = useMemo(() => {
    const games = data?.games;
    if (!games) return [];
    const filtered = games.filter((g) => {
      if (
        search.trim() &&
        !g.name.toLowerCase().includes(search.trim().toLowerCase())
      ) {
        return false;
      }
      if (betFilter !== "all" && g.bestBetOverall !== betFilter) {
        return false;
      }
      if (matchFilter === "both" && !g.bothAboveTarget) {
        return false;
      }
      if (matchFilter === "favorites" && !favorites.includes(g.id)) {
        return false;
      }
      if (rtpOverride !== null && g.maxRtp < rtpOverride) {
        return false;
      }
      return true;
    });

    if (sortBy === "default") return filtered;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "dist_sites_rtp": {
          const aDist = a.primaryBetSnapshot?.rtp ?? a.maxRtp;
          const bDist = b.primaryBetSnapshot?.rtp ?? b.maxRtp;
          if (bDist !== aDist) return bDist - aDist;
          if (b.listedCount !== a.listedCount) return b.listedCount - a.listedCount;
          if (b.maxRtp !== a.maxRtp) return b.maxRtp - a.maxRtp;
          return b.avgRtp - a.avgRtp;
        }
        case "avg_desc":
          if (b.avgRtp !== a.avgRtp) return b.avgRtp - a.avgRtp;
          return b.listedCount - a.listedCount;
        case "max_desc":
          if (b.maxRtp !== a.maxRtp) return b.maxRtp - a.maxRtp;
          return b.avgRtp - a.avgRtp;
        case "listed_desc":
          if (b.listedCount !== a.listedCount) return b.listedCount - a.listedCount;
          return b.avgRtp - a.avgRtp;
        case "name_asc":
          return a.name.localeCompare(b.name, "pt-BR");
        default:
          return 0;
      }
    });
  }, [betFilter, data, favorites, matchFilter, rtpOverride, search, sortBy]);

  return (
    <div className="min-h-screen bg-[#090b10] text-zinc-100">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 bottom-4 z-50 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur-md ${
            toast.type === "error"
              ? "border-rose-500/40 bg-rose-950/90 text-rose-100"
              : "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0d1017]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-yellow-600 text-zinc-950 shadow-lg shadow-amber-500/20">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                RTP Radar
              </h1>
              <p className="text-xs text-zinc-400">
                {data?.configSummary.sites.length
                  ? data.configSummary.sites.map((s) => s.label).join(" vs ")
                  : "Comparador em tempo real"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {data?.configSummary.showCasasSuggestions &&
              data.configSummary.suggestedCasas.length > 0 && (
                <a
                  href="#sugestao-casas"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Casas Recomendadas
                </a>
              )}

            {visits !== null && (
              <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300">
                <Eye className="h-3.5 w-3.5 text-emerald-400" />
                <span>Acessos:</span>
                <span className="font-mono font-bold text-emerald-300">
                  {visits.toLocaleString("pt-BR")}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span>Próxima sinc.:</span>
              <span className="font-mono font-bold text-amber-300">
                {countdown}
              </span>
            </div>

            <button
              type="button"
              onClick={() => fetchRadar(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/20 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              {refreshing ? "Atualizando..." : "Atualizar"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* KPI Summary Strip */}
        {data && (
          <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#111520] p-3.5">
              <span className="text-xs text-zinc-400">RTP Alvo</span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-extrabold text-amber-400">
                  &ge; {effectiveTargetRtp}%
                </span>
                {rtpOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setRtpOverride(null)}
                    className="text-[11px] text-zinc-400 underline hover:text-white"
                  >
                    resetar
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111520] p-3.5">
              <span className="text-xs text-zinc-400">Exibindo (Cruzados)</span>
              <div className="mt-1 text-xl font-extrabold text-white">
                {filteredGames.length}{" "}
                <span className="text-xs font-normal text-zinc-400">
                  / Top {data.configSummary.maxGames} cada site
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111520] p-3.5">
              <span className="text-xs text-zinc-400">Base Coletada</span>
              <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs font-bold text-zinc-200">
                {data.siteStats.map((s) => (
                  <span key={s.id}>
                    {s.label}: {s.totalCount}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111520] p-3.5">
              <span className="text-xs text-zinc-400">Casas Ativas</span>
              <div className="mt-1 text-xl font-extrabold text-emerald-400">
                {data.configSummary.activeCasasCount}
              </div>
            </div>
          </section>
        )}

        {/* Scrape Warnings */}
        {(data?.siteStats.some((s) => s.error) || error) && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-1">
              {error && <p>{error}</p>}
              {data?.siteStats
                .filter((s) => s.error)
                .map((s) => (
                  <p key={s.id}>
                    {s.label}: {s.error}
                  </p>
                ))}
            </div>
          </div>
        )}

        {/* Provider Tabs */}
        {data?.configSummary.enabledProviders &&
          data.configSummary.enabledProviders.length > 0 && (
            <section
              aria-label="Filtro de provedores"
              className="mb-4 flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                onClick={() => setProviderFilter("all")}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  providerFilter === "all"
                    ? "bg-amber-400 text-zinc-950 shadow-md shadow-amber-500/20"
                    : "border border-white/10 bg-[#111520] text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                Todos os Provedores
              </button>
              {data.configSummary.enabledProviders.map((prov) => (
                <button
                  key={prov.key}
                  type="button"
                  onClick={() => setProviderFilter(prov.key)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    providerFilter === prov.key
                      ? "bg-amber-400 text-zinc-950 shadow-md shadow-amber-500/20"
                      : "border border-white/10 bg-[#111520] text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  {prov.label}
                </button>
              ))}
            </section>
          )}

        {/* Filters Bar */}
        <section className="mb-6 rounded-2xl border border-white/10 bg-[#111520] p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            {/* Search */}
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <Search className="h-3.5 w-3.5" />
                Buscar Slot
              </span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex: Fortune Tiger, Ox..."
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            {/* Bet Recommendation Filter */}
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <Filter className="h-3.5 w-3.5" />
                Melhor Aposta
              </span>
              <select
                value={betFilter}
                onChange={(e) => setBetFilter(e.target.value as "all" | BetTier)}
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="all">Todas as apostas</option>
                <option value="minima">Melhor na Mínima</option>
                <option value="padrao">Melhor na Padrão</option>
                <option value="maxima">Melhor na Máxima</option>
              </select>
            </label>

            {/* Comparison Mode / Favorites Filter */}
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Critério de Exibição
              </span>
              <select
                value={
                  matchFilter === "favorites"
                    ? "favorites"
                    : effectiveMode
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "favorites") {
                    setMatchFilter("favorites");
                  } else {
                    setMatchFilter("all");
                    setModeOverride(val as ComparisonMode);
                  }
                }}
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="site1_plus_site2">
                  Cruzado: Top N de cada site ativo
                </option>
                <option value="both_above_target">
                  Todos os sites ativos &ge; Alvo
                </option>
                <option value="favorites">Somente Favoritos</option>
              </select>
            </label>

            {/* Sort Order */}
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <ArrowUpDown className="h-3.5 w-3.5" />
                Ordenação
              </span>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | "dist_sites_rtp"
                      | "default"
                      | "avg_desc"
                      | "max_desc"
                      | "listed_desc"
                      | "name_asc"
                  )
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="dist_sites_rtp">
                  Maior Distribuição + Mais Sites + RTP
                </option>
                <option value="default">Mais Sites + Maior RTP</option>
                <option value="avg_desc">Maior Média Geral</option>
                <option value="max_desc">Maior RTP Máximo</option>
                <option value="listed_desc">Mais Sites Listados</option>
                <option value="name_asc">Nome (A–Z)</option>
              </select>
            </label>

            {/* Quick RTP Filter */}
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-400">
                <span>Filtro Rápido de RTP</span>
                <span className="font-mono font-bold text-amber-400">
                  {effectiveTargetRtp}%
                </span>
              </span>
              <input
                type="range"
                min={50}
                max={99}
                value={effectiveTargetRtp}
                onChange={(e) => setRtpOverride(Number(e.target.value))}
                className="mt-2 w-full accent-amber-400"
              />
            </label>
          </div>
        </section>

        {/* Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-[520px] animate-pulse rounded-2xl border border-white/10 bg-[#111520]"
              />
            ))}
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#111520] p-10 text-center">
            <p className="text-base font-semibold text-zinc-200">
              Nenhum jogo encontrado com RTP &ge; {effectiveTargetRtp}% neste momento.
            </p>
            <p className="mt-1.5 text-sm text-zinc-400">
              Os sites atualizam a cada {data?.configSummary.refreshIntervalMinutes ?? 5} minutos. Você também pode ajustar o filtro rápido de RTP acima.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredGames.map((game) => (
              <SlotCard
                key={game.id}
                game={game}
                sitesMeta={data?.configSummary.sites ?? []}
                targetRtp={effectiveTargetRtp}
                isFavorite={favorites.includes(game.id)}
                onToggleFavorite={toggleFavorite}
                onPlay={handlePlay}
                playingGame={playingGame}
              />
            ))}
          </div>
        )}

        {/* Sugestão de casas */}
        {data?.configSummary.showCasasSuggestions &&
          data.configSummary.suggestedCasas.length > 0 && (
            <section
              id="sugestao-casas"
              className="mt-10 scroll-mt-24 rounded-2xl border border-amber-400/25 bg-[#111520] p-6"
            >
              <div className="mb-5 text-center sm:text-left">
                <h2 className="flex items-center justify-center gap-2 text-lg font-extrabold text-white sm:justify-start">
                  <Sparkles className="h-5 w-5 text-amber-400" />
                  Sugestão de casas
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Acesse diretamente uma das plataformas recomendadas abaixo
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.configSummary.suggestedCasas.map((casa) => (
                  <a
                    key={casa.id}
                    href={casa.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col items-center justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900/90 to-zinc-950 p-6 text-center shadow-lg transition duration-200 hover:-translate-y-1 hover:border-amber-400/50 hover:shadow-amber-500/10"
                  >
                    <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black/40 p-3">
                      {casa.logoUrl ? (
                        <img
                          src={casa.logoUrl}
                          alt={casa.name}
                          loading="lazy"
                          className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/15 text-2xl font-extrabold text-amber-300">
                          {casa.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="w-full space-y-2.5">
                      <span className="block truncate text-base font-extrabold text-white group-hover:text-amber-300">
                        {casa.name}
                      </span>
                      <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-amber-400/15 px-4 py-2 text-xs font-bold text-amber-300 transition group-hover:bg-amber-400 group-hover:text-zinc-950">
                        Acessar Casa
                        <ExternalLink className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          )}

        {/* Footer / Apoie o Projeto */}
        {data?.configSummary.showDonateButton && (
          <footer className="mt-8 rounded-2xl border border-white/10 bg-[#111520] p-5 text-center">
            <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
              Apoie o Projeto
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Projeto experimental. Se quiser contribuir com o desenvolvimento:
            </p>
            <div className="mt-3 flex justify-center">
              <form
                action="https://www.paypal.com/donate"
                method="post"
                target="_blank"
              >
                <input
                  type="hidden"
                  name="hosted_button_id"
                  value="BAH5WCKSZLBQW"
                />
                <input
                  type="image"
                  src="https://www.paypalobjects.com/pt_BR/BR/i/btn/btn_donateCC_LG.gif"
                  name="submit"
                  title="PayPal - The safer, easier way to pay online!"
                  alt="Faça doações com o botão do PayPal"
                  className="border-0"
                />
                <img
                  alt=""
                  src="https://www.paypal.com/pt_BR/i/scr/pixel.gif"
                  width={1}
                  height={1}
                  className="border-0"
                />
              </form>
            </div>
          </footer>
        )}
      </main>
    </div>
  );
}
