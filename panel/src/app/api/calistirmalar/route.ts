import { calistirmalar } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await calistirmalar());
  } catch (e) {
    return hataYaniti(e);
  }
}
