import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import {
  getConfig,
  getLastWriteError,
  getStorageMode,
  saveConfig,
} from "@/lib/config";
import { invalidateScrapeCache } from "@/lib/scraper";
import { getVisitsCount } from "@/lib/visits";
import type { RadarConfig } from "@/lib/types";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const [config, visitsCount] = await Promise.all([
    getConfig(),
    getVisitsCount(),
  ]);
  return NextResponse.json({
    ...config,
    adminPassword: "", // Never send raw password back; empty means keep current
    storageMode: getStorageMode(),
    storageError: getLastWriteError(),
    visitsCount,
  });
}

export async function PUT(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const current = await getConfig();
    const body = (await request.json()) as Partial<RadarConfig>;

    const nextConfig: RadarConfig = {
      targetRtp: body.targetRtp ?? current.targetRtp,
      maxGames: body.maxGames ?? current.maxGames,
      refreshIntervalMinutes:
        body.refreshIntervalMinutes ?? current.refreshIntervalMinutes,
      syncAtMinutes: body.syncAtMinutes ?? current.syncAtMinutes,
      sites: Array.isArray(body.sites) ? body.sites : current.sites,
      enabledProviders: Array.isArray(body.enabledProviders)
        ? body.enabledProviders
        : current.enabledProviders,
      comparisonMode: body.comparisonMode ?? current.comparisonMode,
      adminPassword:
        body.adminPassword && body.adminPassword.trim().length > 0
          ? body.adminPassword.trim()
          : current.adminPassword,
      showDonateButton:
        typeof body.showDonateButton === "boolean"
          ? body.showDonateButton
          : current.showDonateButton,
      showCasasSuggestions:
        typeof body.showCasasSuggestions === "boolean"
          ? body.showCasasSuggestions
          : current.showCasasSuggestions,
      casas: Array.isArray(body.casas) ? body.casas : current.casas,
    };

    const saved = await saveConfig(nextConfig);
    invalidateScrapeCache();

    return NextResponse.json({
      ...saved,
      adminPassword: "",
      storageMode: getStorageMode(),
      storageError: getLastWriteError(),
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao salvar configurações." },
      { status: 400 }
    );
  }
}
