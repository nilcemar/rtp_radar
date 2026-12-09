import { NextResponse } from "next/server";
import { getVisitsCount, incrementVisitsCount } from "@/lib/visits";

export async function GET() {
  const count = await getVisitsCount();
  return NextResponse.json({ count });
}

export async function POST() {
  const count = await incrementVisitsCount();
  return NextResponse.json({ count });
}
