import { NextRequest, NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getRadarData } from "@/lib/scraper";
import type { ComparisonMode } from "@/lib/types";

export async function GET(request: NextRequest) {
  const config = await getConfig();
  const { searchParams } = new URL(request.url);

  const force = searchParams.get("force") === "1";
  const targetRtpParam = searchParams.get("targetRtp");
  const modeParam = searchParams.get("mode");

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

  const data = await getRadarData(effectiveConfig, force);
  return NextResponse.json(data);
}
