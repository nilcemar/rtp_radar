import { NextRequest, NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getRadarData } from "@/lib/scraper";
import type { ComparisonMode, ProviderKey } from "@/lib/types";

const VALID_PROVIDERS = new Set<ProviderKey>(["pg", "pragmatic", "tada", "cp"]);

export async function GET(request: NextRequest) {
  const config = await getConfig();
  const { searchParams } = new URL(request.url);

  const force = searchParams.get("force") === "1";
  const targetRtpParam = searchParams.get("targetRtp");
  const modeParam = searchParams.get("mode");
  const providerParam = searchParams.get("provider");
  const providerFilter: ProviderKey | "all" =
    providerParam && VALID_PROVIDERS.has(providerParam as ProviderKey)
      ? (providerParam as ProviderKey)
      : "all";

  const effectiveConfig = {
    ...config,
    targetRtp:
      targetRtpParam !== null && Number.isFinite(Number(targetRtpParam))
        ? Math.min(100, Math.max(1, Number(targetRtpParam)))
        : config.targetRtp,
    comparisonMode:
      modeParam === "both_above_target" || modeParam === "site1_plus_site2"
        ? (modeParam as ComparisonMode)
        : config.comparisonMode,
  };

  const data = await getRadarData(effectiveConfig, force, providerFilter);
  return NextResponse.json(data);
}
