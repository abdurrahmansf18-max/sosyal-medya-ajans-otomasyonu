import { akisYaniti, atlaOku } from "@/lib/akis-yaniti";
import { olayAkisi } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await akisYaniti(istek, (iptal) => olayAkisi(id, iptal), atlaOku(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}
