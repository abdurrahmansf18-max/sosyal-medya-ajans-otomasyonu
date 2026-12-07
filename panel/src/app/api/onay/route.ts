import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { kararVerVeYayinla } from "@/lib/onay";

export const dynamic = "force-dynamic";

/** Onay veya ret: {video_id, karar: "onaylandi"|"reddedildi", karar_veren, not?}; onayda yayını otomatik başlatır. */
export async function POST(istek: Request) {
  try {
    const g: any = await istek.json().catch(() => null);
    if (!g || typeof g.video_id !== "string") throw new PanelHatasi("GECERSIZ_ISTEK", "video_id gerekli.", 422);
    return Response.json(await kararVerVeYayinla({ video_id: g.video_id, karar: g.karar, karar_veren: g.karar_veren, not: g.not }));
  } catch (e) {
    return hataYaniti(e);
  }
}
