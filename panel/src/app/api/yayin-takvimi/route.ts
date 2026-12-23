import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { takvimKaydet, takvimVePlan } from "@/lib/yayin-takvimi";

export const dynamic = "force-dynamic";

/** Paylaşım takvimi ve planı (sıradaki paylaşımlar, paylaşılamayan videolar). */
export async function GET() {
  try {
    return Response.json(await takvimVePlan());
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Takvimi kaydeder: {etkin, gunler: {pazartesi: ["18:30"], …}, temel?}; `temel` ekranın yüklendiği andaki takvimdir. */
export async function PUT(istek: Request) {
  try {
    const g = await istek.json().catch(() => {
      throw new PanelHatasi("GECERSIZ_TAKVIM", "Gövde JSON değil.", 422);
    });
    return Response.json(await takvimVePlan(await takvimKaydet(g)));
  } catch (e) {
    return hataYaniti(e);
  }
}
