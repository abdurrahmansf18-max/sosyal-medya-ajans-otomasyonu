import { hataYaniti } from "@/lib/hata";
import { sohbetAkisi } from "@/lib/sohbet";

export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const sira = Number(new URL(istek.url).searchParams.get("sira") ?? 0);
    const akis = await sohbetAkisi((await params).id, sira, istek.signal);
    return new Response(akis, {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
    });
  } catch (e) {
    return hataYaniti(e);
  }
}
