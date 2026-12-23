import { claudeHesapDegistir, claudeHesapOku } from "@/lib/claude-hesap";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Ajanların kullandığı Claude aboneliği: anahtar nereden geliyor (sözleşme → `claude-hesap`). */
export async function GET(istek: Request) {
  try {
    return Response.json(await claudeHesapOku(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Yeni hesabın anahtarı: orkestratör dener, çalışırsa kaydeder. Yanıtta anahtar yer almaz. */
export async function PUT(istek: Request) {
  try {
    return Response.json(await claudeHesapDegistir(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}
