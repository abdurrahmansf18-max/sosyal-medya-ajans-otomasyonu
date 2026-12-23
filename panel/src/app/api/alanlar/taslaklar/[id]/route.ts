import { taslakKarari } from "@/lib/alanlar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Şefin hazırladığı alan kartı taslağına kullanıcının kararı: {karar: "onay" | "ret"}. */
export async function POST(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await istek.json().catch(() => ({}));
    return Response.json(await taslakKarari((await params).id, g?.karar));
  } catch (e) {
    return hataYaniti(e);
  }
}
