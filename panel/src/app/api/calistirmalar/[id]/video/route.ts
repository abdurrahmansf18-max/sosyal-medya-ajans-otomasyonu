import { hataYaniti } from "@/lib/hata";
import { calistirmaVideoYaniti } from "@/lib/urun";

export const dynamic = "force-dynamic";

/** Onaya gitmeden yarıda kalan çalıştırmanın videosu (ör. kalite kontrolünden geçmedi). */
export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return await calistirmaVideoYaniti((await params).id, istek.headers.get("range"));
  } catch (e) {
    return hataYaniti(e);
  }
}
