import { ayarlariKaydet, ayarlariOku, ayarSecenekleri } from "@/lib/ayarlar";
import { hataYaniti, PanelHatasi } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ ayarlar: await ayarlariOku(), secenekler: ayarSecenekleri() });
  } catch (e) {
    return hataYaniti(e);
  }
}

export async function PUT(istek: Request) {
  try {
    const g = await istek.json().catch(() => {
      throw new PanelHatasi("GECERSIZ_AYAR", "Gövde JSON değil.", 422);
    });
    return Response.json({ ayarlar: await ayarlariKaydet(g) });
  } catch (e) {
    return hataYaniti(e);
  }
}
