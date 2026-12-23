import { kuyrukOku } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Çalıştırma kuyruğu: yürüyen ve sıradaki işler (sözleşme → "Çalıştırma kuyruğu"). */
export async function GET() {
  try {
    return Response.json(await kuyrukOku());
  } catch (e) {
    return hataYaniti(e);
  }
}
