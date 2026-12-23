import { hafizaOku } from "@/lib/hafiza";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Şefin hafızasının okunur hâli (Hafıza ekranı). Salt okunur: hafızayı şef yazar. */
export async function GET() {
  try {
    return Response.json(await hafizaOku());
  } catch (e) {
    return hataYaniti(e);
  }
}
