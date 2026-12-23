import { claudeKotaOku } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Claude aboneliğinin son okunan 5 saatlik ve haftalık kullanımı (sözleşme → `claude-kota`). */
export async function GET() {
  try {
    return Response.json(await claudeKotaOku());
  } catch (e) {
    return hataYaniti(e);
  }
}
