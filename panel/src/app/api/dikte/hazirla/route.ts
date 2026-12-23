import { dikteHazirla } from "@/lib/dikte";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function POST(istek: Request) {
  try {
    return Response.json(await dikteHazirla(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}
