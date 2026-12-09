import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";

export async function GET() {
  const config = await getConfig();
  const activeCasas = config.casas.filter((c) => c.active && c.url.trim().length > 0);

  if (activeCasas.length === 0) {
    return NextResponse.json(
      { error: "Nenhuma casa ativa configurada na área administrativa." },
      { status: 404 }
    );
  }

  const chosen = activeCasas[Math.floor(Math.random() * activeCasas.length)];
  return NextResponse.json({
    id: chosen.id,
    name: chosen.name,
    url: chosen.url,
  });
}
