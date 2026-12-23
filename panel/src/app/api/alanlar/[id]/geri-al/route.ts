import { oncekiSurumeDon } from "@/lib/alanlar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Alan kartının önceki sürümüne döner. */
export async function POST(_istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await oncekiSurumeDon((await params).id));
  } catch (e) {
    return hataYaniti(e);
  }
}
