import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { mesajGonder } from "@/lib/sohbet";

export const dynamic = "force-dynamic";

export async function POST(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const govde: any = await istek.json().catch(() => {
      throw new PanelHatasi("GECERSIZ_ISTEK", "Gövde JSON olmalı: {metin}.", 422);
    });
    return Response.json(await mesajGonder((await params).id, govde?.metin), { status: 202 });
  } catch (e) {
    return hataYaniti(e);
  }
}
