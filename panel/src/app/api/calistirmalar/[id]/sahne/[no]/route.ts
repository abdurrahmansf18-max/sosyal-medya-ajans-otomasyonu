import { hataYaniti } from "@/lib/hata";
import { sahneYaniti } from "@/lib/urun";

export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ id: string; no: string }> }) {
  try {
    const { id, no } = await params;
    return await sahneYaniti(id, Number(no), istek.headers.get("range"));
  } catch (e) {
    return hataYaniti(e);
  }
}
