import { calistirmalar, videoDurumlariEkle } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sonuc = await calistirmalar();
    return Response.json({ ...sonuc, liste: await videoDurumlariEkle(sonuc.liste) });
  } catch (e) {
    return hataYaniti(e);
  }
}
