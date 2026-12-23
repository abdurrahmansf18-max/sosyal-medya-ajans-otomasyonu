import { alanlarGorunumu } from "@/lib/alanlar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** İçerik alanları: kartlar, onay bekleyen taslaklar, seçili alan. */
export async function GET() {
  try {
    return Response.json(await alanlarGorunumu());
  } catch (e) {
    return hataYaniti(e);
  }
}
