import { ajanMimarileri, ajanModelleri, ayarlariKaydet, ayarlariOku, ayarSecenekleri } from "@/lib/ayarlar";
import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { temizlikOzeti } from "@/lib/temizlik";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [ayarlar, mimariler, temizlik] = await Promise.all([ayarlariOku(), ajanMimarileri(), temizlikOzeti().catch(() => null)]);
    return Response.json({
      ayarlar,
      secenekler: ayarSecenekleri(),
      ajan_mimarileri: mimariler,
      ajan_modelleri: ajanModelleri(ayarlar, mimariler),
      temizlik,
    });
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Gövde: {ayarlar, temel}; `temel` ekranın yüklendiği andaki ayarlardır. */
export async function PUT(istek: Request) {
  try {
    const g = await istek.json().catch(() => {
      throw new PanelHatasi("GECERSIZ_AYAR", "Gövde JSON değil.", 422);
    });
    return Response.json({ ayarlar: await ayarlariKaydet(g?.ayarlar, g?.temel) });
  } catch (e) {
    return hataYaniti(e);
  }
}
