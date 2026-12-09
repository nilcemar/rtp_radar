"use client";

import { useState } from "react";
import { Heart, Play, Sparkles, TrendingUp } from "lucide-react";
import type { BetTier, ComparedGame } from "@/lib/types";

interface SiteMeta {
  id: string;
  label: string;
  url: string;
}

interface SlotCardProps {
  game: ComparedGame;
  sitesMeta: SiteMeta[];
  targetRtp: number;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onPlay: (gameName: string) => void;
  playingGame: boolean;
}

function getBarColorClass(value: number): string {
  if (value >= 65) return "bg-[#2ee579]";
  if (value >= 45) return "bg-[#f8cd4d]";
  return "bg-[#ff3b3b]";
}

function formatBetTierLabel(tier: BetTier | null): string {
  switch (tier) {
    case "minima":
      return "Mínima";
    case "padrao":
      return "Padrão";
    case "maxima":
      return "Máxima";
    default:
      return "—";
  }
}

export function SlotCard({
  game,
  sitesMeta,
  targetRtp,
  isFavorite,
  onToggleFavorite,
  onPlay,
  playingGame,
}: SlotCardProps) {
  const betSnap = game.primaryBetSnapshot;
  const dist = betSnap?.rtp ?? game.maxRtp ?? 0;

  const minima = betSnap?.minima ?? 0;
  const padrao = betSnap?.padrao ?? 0;
  const maxima = betSnap?.maxima ?? 0;
  const hasBetBars = minima > 0 || padrao > 0 || maxima > 0;

  const ranges = betSnap?.betRanges;
  const bestBet = game.bestBetOverall;

  const imageCandidates =
    game.imageUrls && game.imageUrls.length > 0
      ? game.imageUrls
      : game.imageUrl
        ? [game.imageUrl]
        : [];
  const [imgIndex, setImgIndex] = useState(0);
  const [iconFailed, setIconFailed] = useState(false);

  const activeImageUrl = imageCandidates[imgIndex] || "";
  const activeIconUrl =
    !iconFailed && game.iconUrl ? game.iconUrl : activeImageUrl;

  const firstTopSite = sitesMeta.find((s) => game.siteIdsInTop.includes(s.id));
  const badgeText = game.bothAboveTarget
    ? `${game.listedCount} Sites >= Alvo`
    : game.listedCount > 1
      ? `Em ${game.listedCount} Sites`
      : firstTopSite
        ? `Top ${firstTopSite.label}`
        : "Destaque";

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-amber-400/25 bg-gradient-to-b from-[#3f4408] via-[#4a4f0a] to-[#d9cf00] shadow-xl shadow-black/50 transition-transform duration-200 hover:-translate-y-1">
      {/* Top Banner */}
      <div className="relative h-40 w-full overflow-hidden bg-zinc-900">
        {activeImageUrl ? (
          <img
            src={activeImageUrl}
            alt={game.name}
            loading="lazy"
            onError={() => setImgIndex((idx) => idx + 1)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-zinc-800 text-xs text-zinc-400">
            Sem imagem
          </div>
        )}

        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/40" />

        {/* Top Badges */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide shadow ${
                game.bothAboveTarget
                  ? "bg-emerald-500 text-zinc-950"
                  : game.listedCount > 1
                    ? "bg-sky-400 text-zinc-950"
                    : "bg-amber-300 text-zinc-950"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {badgeText}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onToggleFavorite(game.id)}
            aria-label={
              isFavorite
                ? `Remover ${game.name} dos favoritos`
                : `Favoritar ${game.name}`
            }
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/80"
          >
            <Heart
              className={`h-4 w-4 ${
                isFavorite ? "fill-rose-500 text-rose-500" : "text-white/90"
              }`}
            />
          </button>
        </div>

        {/* Distribuição % overlay at bottom of banner */}
        <div className="absolute inset-x-0 bottom-1.5 text-center">
          <span className="text-sm font-extrabold tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
            Distribuição: {dist}%
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex flex-1 flex-col bg-gradient-to-b from-black/85 via-black/45 to-transparent px-3.5 pt-3 pb-3.5 text-white">
        {/* Icon + Game Title */}
        <div className="flex items-center gap-2.5">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-zinc-900">
            {activeIconUrl ? (
              <img
                src={activeIconUrl}
                alt={game.name}
                loading="lazy"
                onError={() => setIconFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs font-bold text-zinc-500">
                {game.name.charAt(0)}
              </div>
            )}
            <span className="absolute right-0.5 bottom-0.5 rounded bg-black/80 px-1 text-[9px] font-bold text-amber-300">
              {game.provider || "PG"}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-extrabold leading-tight text-white">
              {game.name}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                {game.provider}
              </span>
              {bestBet && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <TrendingUp className="h-3 w-3" />
                  Melhor Bet: {formatBetTierLabel(bestBet)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Comparison Grid with Site Labels + Média Geral */}
        <div
          className={`mt-2.5 grid gap-1.5 rounded-xl border border-white/10 bg-black/45 p-2 text-center text-xs ${
            sitesMeta.length <= 1 ? "grid-cols-1" : "grid-cols-2"
          }`}
        >
          {sitesMeta.map((site) => {
            const snap = game.sites[site.id] ?? null;
            return (
              <div
                key={site.id}
                className="rounded-lg bg-white/[0.03] px-1.5 py-1"
              >
                <span
                  title={site.label}
                  className="block truncate text-[10px] font-semibold tracking-wide text-zinc-400 uppercase"
                >
                  {site.label}
                </span>
                <span
                  className={`text-sm font-extrabold ${
                    snap
                      ? snap.rtp >= targetRtp
                        ? "text-emerald-400"
                        : snap.rtp >= 80
                          ? "text-amber-300"
                          : "text-rose-400"
                      : "text-zinc-500"
                  }`}
                >
                  {snap ? `${snap.rtp}%` : "N/D"}
                </span>
              </div>
            );
          })}

          <div
            className={`flex items-center justify-between rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 ${
              sitesMeta.length > 1 ? "col-span-2" : ""
            }`}
          >
            <span className="text-[10px] font-bold tracking-wider text-amber-200 uppercase">
              Média ({game.listedCount}{" "}
              {game.listedCount === 1 ? "leitura" : "leituras"})
            </span>
            <span
              className={`text-sm font-extrabold ${
                game.avgRtp >= targetRtp
                  ? "text-emerald-400"
                  : game.avgRtp >= 80
                    ? "text-amber-300"
                    : "text-rose-400"
              }`}
            >
              {game.avgRtp}%
            </span>
          </div>
        </div>

        {/* Bet Level Progress Bars (Mínima / Padrão / Máxima) — hidden when all 0 */}
        {hasBetBars && (
          <div className="mt-3 space-y-2 text-center text-xs font-bold">
            {[
              { label: "Aposta Mínima", val: minima, tier: "minima" as BetTier },
              { label: "Aposta Padrão", val: padrao, tier: "padrao" as BetTier },
              { label: "Aposta Máxima", val: maxima, tier: "maxima" as BetTier },
            ].map((item) => {
              const isBest = bestBet === item.tier && item.val > 0;
              return (
                <div key={item.tier}>
                  <div className="flex items-center justify-center gap-1.5">
                    <span className={isBest ? "text-emerald-300" : "text-white"}>
                      {item.label}: {item.val}%
                    </span>
                    {isBest && (
                      <span className="rounded bg-emerald-400/20 px-1.5 py-0.2 text-[9px] font-bold uppercase text-emerald-300">
                        Top
                      </span>
                    )}
                  </div>
                  <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${getBarColorClass(item.val)}`}
                      style={{
                        width: `${Math.min(100, Math.max(0, item.val))}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* APOSTAS SUGERIDAS — hidden when unavailable */}
        {ranges && (
          <div className="mt-3.5 rounded-2xl border border-amber-200/15 bg-black/35 p-3 text-center">
            <div className="text-[11px] font-extrabold tracking-widest text-amber-200 uppercase">
              Apostas Sugeridas
            </div>

            <div className="mt-2 space-y-2 text-[11px]">
              <div>
                <div className="font-bold text-white/90 uppercase">Mínima</div>
                <div className="mt-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white/80">
                      BET BÔNUS:
                    </span>
                    <span className="min-w-14 rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-zinc-900">
                      {ranges.bonus ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white/80">
                      BET CONEXÃO:
                    </span>
                    <span className="min-w-14 rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-zinc-900">
                      {ranges.conexao ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white/80">
                      BET EXTRA:
                    </span>
                    <span className="min-w-14 rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-zinc-900">
                      {ranges.extra ?? "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <div className="font-bold text-white/90 uppercase">Padrão</div>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(ranges.padraoValues && ranges.padraoValues.length > 0
                    ? ranges.padraoValues
                    : ["—", "—"]
                  ).map((val, idx) => (
                    <span
                      key={idx}
                      className="rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-zinc-900"
                    >
                      {val}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-bold text-white/90 uppercase">Máxima</div>
                <div className="mt-1">
                  <span className="inline-block w-full rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-zinc-900">
                    {ranges.maximaValue ?? "—"}
                  </span>
                </div>
              </div>

              <div className="pt-1 text-[10px] text-white/65">
                <div>{ranges.minima}</div>
                <div>{ranges.padrao}</div>
                <div>{ranges.maxima}</div>
              </div>
            </div>
          </div>
        )}

        {/* Jogar Button */}
        <button
          type="button"
          onClick={() => onPlay(game.name)}
          disabled={playingGame}
          className="mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#f5dc93] py-2.5 text-sm font-extrabold text-zinc-950 shadow-md transition hover:bg-[#ffe8a6] active:scale-[0.99] disabled:opacity-60"
        >
          <span>Jogar</span>
          <Play className="h-3.5 w-3.5 fill-zinc-950" />
        </button>
      </div>
    </article>
  );
}
