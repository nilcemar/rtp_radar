import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getVisitsCount, setVisitsCount } from "@/lib/visits";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const count = await getVisitsCount();
  return NextResponse.json({ count });
}

export async function PUT(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { count?: number };
    if (typeof body.count !== "number" || !Number.isFinite(body.count)) {
      return NextResponse.json(
        { error: "Informe um número válido de visitantes." },
        { status: 400 }
      );
    }

    const updated = await setVisitsCount(body.count);
    return NextResponse.json({ count: updated });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar contador de visitantes." },
      { status: 400 }
    );
  }
}
