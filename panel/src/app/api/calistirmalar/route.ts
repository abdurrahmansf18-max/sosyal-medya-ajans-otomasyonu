import { calistirmalar, kuyrukOku, videoBilgileriEkle } from "@/lib/calistirici";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Çalıştırmalar ve kuyruk (yürüyen ve sıradaki işler, sırasıyla); ekranlar ikisini tek istekte alır. */
export async function GET() {
  try {
    const sonuc = await calistirmalar();
    const [liste, kuyruk] = await Promise.all([videoBilgileriEkle(sonuc.liste), kuyrukOku(sonuc.liste, sonuc.calistirici.erisilebilir)]);
    return Response.json({ ...sonuc, liste, kuyruk });
  } catch (e) {
    return hataYaniti(e);
  }
}
