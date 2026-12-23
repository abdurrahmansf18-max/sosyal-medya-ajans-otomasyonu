import { hataYaniti } from "@/lib/hata";
import { oneriKarari } from "@/lib/oneriler";

export const dynamic = "force-dynamic";

/** Kullanıcının kararı: {karar: "onay" | "ret"}. */
export async function POST(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const g = await istek.json().catch(() => ({}));
    return Response.json(await oneriKarari((await params).id, g?.karar));
  } catch (e) {
    return hataYaniti(e);
  }
}
