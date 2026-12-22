import { hataYaniti } from "@/lib/hata";
import { urunOzeti } from "@/lib/urun";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await urunOzeti((await params).id));
  } catch (e) {
    return hataYaniti(e);
  }
}
