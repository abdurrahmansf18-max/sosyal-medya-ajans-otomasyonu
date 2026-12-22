import { anahtarKaydet, anahtarSil, ayniKokenZorunlu, baglantiDurumu, saglayiciDogrula } from "@/lib/baglantilar";
import { hataYaniti, PanelHatasi } from "@/lib/hata";

export const dynamic = "force-dynamic";

type Baglam = { params: Promise<{ saglayici: string }> };

/** Anahtarı kaydeder. Yanıtta anahtar değil, yalnızca bağlantı durumu döner. */
export async function PUT(istek: Request, { params }: Baglam) {
  try {
    ayniKokenZorunlu(istek);
    const saglayici = saglayiciDogrula((await params).saglayici);
    const g = await istek.json().catch(() => null);
    if (!g || typeof g !== "object") throw new PanelHatasi("GECERSIZ_ANAHTAR", "Gövde JSON değil.", 422);
    await anahtarKaydet(saglayici, g);
    return Response.json(await baglantiDurumu(saglayici));
  } catch (e) {
    return hataYaniti(e);
  }
}

export async function DELETE(istek: Request, { params }: Baglam) {
  try {
    ayniKokenZorunlu(istek);
    const saglayici = saglayiciDogrula((await params).saglayici);
    await anahtarSil(saglayici);
    return Response.json(await baglantiDurumu(saglayici));
  } catch (e) {
    return hataYaniti(e);
  }
}
