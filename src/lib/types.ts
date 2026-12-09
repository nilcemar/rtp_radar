export type ComparisonMode = "site1_plus_site2" | "both_above_target";

export type BetTier = "minima" | "padrao" | "maxima";

export type ProviderKey = "pg" | "pragmatic" | "tada" | "cp";

export interface BetRanges {
  minima: string;
  padrao: string;
  maxima: string;
  bonus?: string;
  conexao?: string;
  extra?: string;
  padraoValues?: string[];
  maximaValue?: string;
}

export interface SiteConfig {
  id: string;
  label: string;
  url: string;
  active: boolean;
  providerUrls?: Partial<Record<ProviderKey, string>>;
}

export interface ScrapedGame {
  name: string;
  normalizedName: string;
  provider: string;
  providerKey: ProviderKey;
  imageUrl: string;
  iconUrl?: string;
  colorBgGame?: string;
  rtp: number;
  minima?: number;
  padrao?: number;
  maxima?: number;
  bestBet?: BetTier | null;
  bets?: string[];
  betRanges?: BetRanges;
  updatedAt?: string;
  sourceSiteId: string;
}

export interface SiteGameSnapshot {
  rtp: number;
  minima?: number;
  padrao?: number;
  maxima?: number;
  bestBet?: BetTier | null;
  betRanges?: BetRanges;
  bets?: string[];
  updatedAt?: string;
}

export interface ComparedGame {
  id: string;
  name: string;
  provider: string;
  providerKey: ProviderKey;
  imageUrl: string;
  imageUrls: string[];
  iconUrl?: string;
  colorBgGame?: string;
  sites: Record<string, SiteGameSnapshot | null>;
  siteIdsInTop: string[];
  listedCount: number;
  aboveTargetCount: number;
  bothAboveTarget: boolean;
  maxRtp: number;
  avgRtp: number;
  bestBetOverall: BetTier | null;
  primaryBetSnapshot: SiteGameSnapshot | null;
}

export interface CasaItem {
  id: string;
  name: string;
  url: string;
  logoUrl?: string;
  active: boolean;
}

export interface RadarConfig {
  targetRtp: number;
  maxGames: number;
  refreshIntervalMinutes: number;
  syncAtMinutes: number[];
  sites: SiteConfig[];
  enabledProviders: ProviderKey[];
  comparisonMode: ComparisonMode;
  adminPassword: string;
  showDonateButton: boolean;
  showCasasSuggestions: boolean;
  casas: CasaItem[];
}

export interface SiteScrapeStat {
  id: string;
  label: string;
  url: string;
  totalCount: number;
  error?: string;
}

export interface RadarResponse {
  games: ComparedGame[];
  allMatchedCount: number;
  siteStats: SiteScrapeStat[];
  lastUpdated: string;
  nextSyncAt: string;
  activeProvider: ProviderKey | "all";
  configSummary: {
    targetRtp: number;
    maxGames: number;
    refreshIntervalMinutes: number;
    syncAtMinutes: number[];
    sites: Array<{ id: string; label: string; url: string }>;
    enabledProviders: Array<{ key: ProviderKey; label: string }>;
    comparisonMode: ComparisonMode;
    activeCasasCount: number;
    showDonateButton: boolean;
    showCasasSuggestions: boolean;
    suggestedCasas: Array<{
      id: string;
      name: string;
      url: string;
      logoUrl?: string;
    }>;
  };
}
