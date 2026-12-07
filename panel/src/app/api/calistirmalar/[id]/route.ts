import { durumDosyadan, videoDurumuEkle } from "@/lib/calistirici";
import { hataYaniti, PanelHatasi } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Ayrıntı ekranı durum.json'u doğrudan veri klasöründen okur: dosya değişince ekran hemen güncellenir. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const d = await durumDosyadan(id);
    if (!d) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
    return Response.json(await videoDurumuEkle(d));
  } catch (e) {
    return hataYaniti(e);
  }
}
