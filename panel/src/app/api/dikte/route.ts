import { yaziyaDok } from "@/lib/dikte";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Form: ses (16 kHz tek kanal WAV), asama (taslak | kesin), onceki (isteğe bağlı, önceki yazının sonu). */
export async function POST(istek: Request) {
  try {
    return Response.json(await yaziyaDok(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}
