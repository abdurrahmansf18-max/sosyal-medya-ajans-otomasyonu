import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { baslikDegistir } from "@/lib/onay";

export const dynamic = "force-dynamic";

/** Videonun başlığını değiştirir: {baslik}. Yanıt güncellenen onay kaydıdır. Instagram'a giden metin değişmez. */
export async function PUT(istek: Request, { params }: { params: Promise<{ video_id: string }> }) {
  try {
    const { video_id } = await params;
    const g: any = await istek.json().catch(() => null);
    if (!g || typeof g !== "object") throw new PanelHatasi("GECERSIZ_ISTEK", "İstek gövdesi {baslik} olmalı.", 422);
    return Response.json(await baslikDegistir(decodeURIComponent(video_id), g.baslik));
  } catch (e) {
    return hataYaniti(e);
  }
}
