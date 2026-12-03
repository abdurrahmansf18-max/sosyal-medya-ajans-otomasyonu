import { hataYaniti } from "@/lib/hata";
import { sohbetler, yeniSohbet } from "@/lib/sohbet";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await sohbetler());
  } catch (e) {
    return hataYaniti(e);
  }
}

export async function POST() {
  try {
    return Response.json(await yeniSohbet(), { status: 201 });
  } catch (e) {
    return hataYaniti(e);
  }
}
