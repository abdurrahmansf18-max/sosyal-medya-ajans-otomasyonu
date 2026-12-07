import { calistirmaIptal } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json(await calistirmaIptal(id));
  } catch (e) {
    return hataYaniti(e);
  }
}
