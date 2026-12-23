import { alanSec } from "@/lib/alanlar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Bundan sonraki videoların içerik alanı: {alan_id}. Yalnızca açık alan. */
export async function POST(istek: Request) {
  try {
    const g = await istek.json().catch(() => ({}));
    return Response.json(await alanSec(g?.alan_id));
  } catch (e) {
    return hataYaniti(e);
  }
}
