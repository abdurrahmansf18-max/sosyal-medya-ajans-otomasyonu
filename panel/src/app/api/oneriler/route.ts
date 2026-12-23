import { hataYaniti } from "@/lib/hata";
import { bekleyenOneriler } from "@/lib/oneriler";

export const dynamic = "force-dynamic";

/** Şefin karar bekleyen ayar önerileri. */
export async function GET() {
  try {
    return Response.json(await bekleyenOneriler());
  } catch (e) {
    return hataYaniti(e);
  }
}
