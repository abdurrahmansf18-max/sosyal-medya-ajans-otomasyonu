import { hataYaniti } from "@/lib/hata";
import { kaynakEkle, kaynakListesi } from "@/lib/kaynaklar";

export const dynamic = "force-dynamic";

/** Kullanıcının kaynakları (?alan=<alan_id>; verilmezse hepsi) ve kaç konuda kullanıldıkları. */
export async function GET(istek: Request) {
  try {
    return Response.json(await kaynakListesi(new URL(istek.url).searchParams.get("alan")));
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Yeni kaynak: JSON {alan_id, baslik, not?, metin | url} veya PDF formu (alan_id, baslik, not?, dosya). */
export async function POST(istek: Request) {
  try {
    return Response.json(await kaynakEkle(istek), { status: 201 });
  } catch (e) {
    return hataYaniti(e);
  }
}
