import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { uretimTakvimiKaydet, uretimTakvimiVePlan } from "@/lib/uretim-takvimi";

export const dynamic = "force-dynamic";

/** Üretim takvimi ve bugünün planı (başlatılanlar, sıradaki saat). */
export async function GET() {
  try {
    return Response.json(await uretimTakvimiVePlan());
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Gövde: {takvim: {etkin, gunluk, gunler, analiz?}, temel}; `temel` ekranın yüklendiği andaki takvimdir. */
export async function PUT(istek: Request) {
  try {
    const g = await istek.json().catch(() => {
      throw new PanelHatasi("GECERSIZ_TAKVIM", "Gövde JSON değil.", 422);
    });
    return Response.json(await uretimTakvimiVePlan(await uretimTakvimiKaydet(g?.takvim, g?.temel)));
  } catch (e) {
    return hataYaniti(e);
  }
}
