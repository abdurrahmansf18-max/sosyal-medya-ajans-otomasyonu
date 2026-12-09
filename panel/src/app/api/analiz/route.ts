import { NextResponse } from "next/server";
import { analizVerisi } from "@/lib/analiz";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await analizVerisi(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return hataYaniti(e);
  }
}
