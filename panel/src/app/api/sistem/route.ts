import { NextResponse } from "next/server";
import { hataYaniti } from "@/lib/hata";
import { sistemOzeti } from "@/lib/sistem";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await sistemOzeti());
  } catch (e) {
    return hataYaniti(e);
  }
}
