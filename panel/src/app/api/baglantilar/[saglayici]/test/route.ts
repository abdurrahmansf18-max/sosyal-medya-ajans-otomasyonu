import { ayniKokenZorunlu, baglantiTesti, saglayiciDogrula } from "@/lib/baglantilar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function POST(istek: Request, { params }: { params: Promise<{ saglayici: string }> }) {
  try {
    ayniKokenZorunlu(istek);
    return Response.json(await baglantiTesti(saglayiciDogrula((await params).saglayici)));
  } catch (e) {
    return hataYaniti(e);
  }
}
