import { akisYaniti, atlaOku } from "@/lib/akis-yaniti";
import { hataYaniti } from "@/lib/hata";
import { sohbetAkisi } from "@/lib/sohbet";

export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    // Çalıştırıcı bu akışı istenen satırdan başlatabildiği için atlanacak satırlar ona bırakılır.
    const sira = Number(new URL(istek.url).searchParams.get("sira") ?? 0) + atlaOku(istek);
    return await akisYaniti(istek, (iptal) => sohbetAkisi(id, sira, iptal), 0);
  } catch (e) {
    return hataYaniti(e);
  }
}
