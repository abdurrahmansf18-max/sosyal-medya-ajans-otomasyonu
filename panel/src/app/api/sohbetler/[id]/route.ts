import { hataYaniti } from "@/lib/hata";
import { sohbetOku } from "@/lib/sohbet";

export const dynamic = "force-dynamic";

export async function GET(_istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await sohbetOku((await params).id));
  } catch (e) {
    return hataYaniti(e);
  }
}
