import { hataYaniti } from "@/lib/hata";
import { kaynakKaldir } from "@/lib/kaynaklar";

export const dynamic = "force-dynamic";

/** Kaynağı ve metnini siler. */
export async function DELETE(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await kaynakKaldir(istek, (await params).id));
  } catch (e) {
    return hataYaniti(e);
  }
}
