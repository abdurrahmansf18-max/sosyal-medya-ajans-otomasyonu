import { baglantiDurumu } from "@/lib/baglantilar";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [elevenlabs, higgsfield] = await Promise.all([baglantiDurumu("elevenlabs"), baglantiDurumu("higgsfield")]);
    return Response.json({ elevenlabs, higgsfield });
  } catch (e) {
    return hataYaniti(e);
  }
}
