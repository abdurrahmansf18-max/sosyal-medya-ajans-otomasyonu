import { hataYaniti } from "@/lib/hata";
import { videoYaniti } from "@/lib/medya";

export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ video_id: string }> }) {
  try {
    const { video_id } = await params;
    return await videoYaniti(decodeURIComponent(video_id), istek.headers.get("range"));
  } catch (e) {
    return hataYaniti(e);
  }
}
