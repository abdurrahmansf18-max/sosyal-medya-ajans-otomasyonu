import { alanDurumu } from "@/lib/alanlar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Alanı kapatır veya açar: {durum: "acik" | "kapali"}. Bilim kapatılamaz. */
export async function POST(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await istek.json().catch(() => ({}));
    return Response.json(await alanDurumu((await params).id, g?.durum));
  } catch (e) {
    return hataYaniti(e);
  }
}
