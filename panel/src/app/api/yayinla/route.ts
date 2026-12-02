import { hataYaniti, PanelHatasi } from "@/lib/hata";
import { yayinBaslat } from "@/lib/yayin";

export const dynamic = "force-dynamic";

export async function POST(istek: Request) {
  try {
    const govde: any = await istek.json().catch(() => null);
    if (typeof govde?.video_id !== "string" || !govde.video_id) throw new PanelHatasi("GECERSIZ_ISTEK", "video_id gerekli.", 422);
    return Response.json(await yayinBaslat(govde.video_id), { status: 202 });
  } catch (e) {
    return hataYaniti(e);
  }
}
