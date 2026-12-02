import { calistir } from "@/lib/calistirici";
import { hataYaniti, PanelHatasi } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** "Çalıştır" eylemi: yalnızca içerik ve analiz. Yayın, onay kontrolüyle /api/yayinla üzerinden gider. */
export async function POST(istek: Request) {
  try {
    const govde: any = await istek.json().catch(() => null);
    if (govde?.tur !== "icerik" && govde?.tur !== "analiz") {
      throw new PanelHatasi("GECERSIZ_ISTEK", "Buradan yalnızca içerik veya analiz çalıştırması başlatılır.", 422);
    }
    const g: Record<string, string> = { tur: govde.tur };
    if (typeof govde.not === "string" && govde.not.trim()) g.not = govde.not.trim();
    return Response.json(await calistir(g), { status: 202 });
  } catch (e) {
    return hataYaniti(e);
  }
}
