import { hataYaniti } from "@/lib/hata";
import { onayListesiGorunumu } from "@/lib/onay";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ videolar: await onayListesiGorunumu() });
  } catch (e) {
    return hataYaniti(e);
  }
}
