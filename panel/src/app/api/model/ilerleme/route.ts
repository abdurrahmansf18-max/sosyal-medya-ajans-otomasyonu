import { ayarlariOku } from "@/lib/ayarlar";

export const dynamic = "force-dynamic";

/** Sahne araçları ve ayarlar.json → servisler'deki adları. Başka bir adrese istek gönderilmez. */
const SERVIS: Record<string, string> = { "wan-uret": "wan_uret", "gorsel-uret": "gorsel_uret", "threejs-render": "threejs_render" };

/**
 * Canlı Akış'ın Model görünümü: süren sahne işinin ilerlemesi (aracın GET /isler/{is_id} yanıtından
 * yalnızca durum, ilerleme ve üretici). Araca ulaşılamazsa da 200 döner (erisilemedi: true).
 */
export async function GET(istek: Request) {
  const q = new URL(istek.url).searchParams;
  const arac = q.get("arac") ?? "";
  const isId = q.get("is_id") ?? "";
  if (!SERVIS[arac] || !/^[A-Za-z0-9._-]{1,100}$/.test(isId)) {
    return Response.json({ kod: "GECERSIZ_ISTEK", mesaj: "arac veya is_id geçersiz." }, { status: 422 });
  }
  try {
    const adres = String((await ayarlariOku())?.servisler?.[SERVIS[arac]] ?? "").replace(/\/$/, "");
    if (!/^https?:\/\//.test(adres)) return Response.json({ erisilemedi: true });
    const y = await fetch(`${adres}/isler/${encodeURIComponent(isId)}`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    if (!y.ok) return Response.json({ erisilemedi: true });
    const is = await y.json();
    const ilerleme = Number(is?.ilerleme);
    return Response.json({
      durum: ["bekliyor", "calisiyor", "tamamlandi", "hata"].includes(is?.durum) ? is.durum : "calisiyor",
      ...(Number.isFinite(ilerleme) ? { ilerleme: Math.min(1, Math.max(0, ilerleme)) } : {}),
      ...(typeof is?.sonuc?.uretici === "string" ? { uretici: is.sonuc.uretici } : {}),
    });
  } catch {
    return Response.json({ erisilemedi: true });
  }
}
