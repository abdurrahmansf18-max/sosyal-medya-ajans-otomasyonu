/**
 * Şefin başlangıç istemindeki "Hazır Bağlam Özeti" için yaşayan hafızayı okuyan saf işlevler.
 * Şef özetteki dosyaları yeniden okumaz; bu yüzden burada kaçan bir kayıt o çalıştırmada hiç uygulanmaz.
 */

/** Markdown tablolarını başlık adlarıyla okur (sütun sırası dosyadan dosyaya değişir; `\|` hücre içi çizgidir). */
export function tabloOku(md: string): Record<string, string>[] {
  const satirlar: Record<string, string>[] = [];
  let basliklar: string[] | undefined;
  for (const ham of md.split("\n")) {
    const s = ham.trim();
    if (!s.startsWith("|") || !s.endsWith("|")) {
      basliklar = undefined;
      continue;
    }
    const h = s.slice(1, -1).split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, "|"));
    if (!basliklar) basliklar = h;
    else if (!h.every((x) => /^:?-+:?$/.test(x))) satirlar.push(Object.fromEntries(basliklar.map((b, i) => [b, h[i] ?? ""])));
  }
  return satirlar;
}

const durumu = (s: Record<string, string>) => (s.Durum ?? "").toLowerCase();

export interface HedefOzeti {
  /** Geçerlilik süresiyle birlikte uygulanacak hedefler. */
  gecerli: string[];
  /** Durumu hâlâ `aktif` ama geçerlilik tarihi geçmiş hedefler; şef durumlarını günceller. */
  suresiDolan: string[];
}

/** hedefler.md → geçerli ve süresi dolmuş aktif hedefler. `Geçerlilik` serbest metindir; içindeki son tarih bitiş sayılır. */
export function hedefleriOku(md: string, bugun: string): HedefOzeti {
  const sonuc: HedefOzeti = { gecerli: [], suresiDolan: [] };
  for (const s of tabloOku(md)) {
    if (!s.Hedef || !durumu(s).startsWith("aktif")) continue;
    const bitis = (s["Geçerlilik"] ?? "").match(/\d{4}-\d{2}-\d{2}/g)?.sort().at(-1);
    if (bitis && bitis < bugun) sonuc.suresiDolan.push(`${s.Hedef} (${bitis})`);
    else sonuc.gecerli.push(s["Geçerlilik"] ? `${s.Hedef} (geçerlilik: ${s["Geçerlilik"]})` : s.Hedef);
  }
  return sonuc;
}

export interface TercihOzeti {
  aktif: string[];
  celiskili: string[];
}

export function tercihleriOku(md: string): TercihOzeti {
  const satirlar = tabloOku(md).filter((s) => s.Tercih);
  return {
    aktif: satirlar.filter((s) => durumu(s).startsWith("aktif")).map((s) => s.Tercih),
    celiskili: satirlar.filter((s) => durumu(s).startsWith("çelişki")).map((s) => s.Tercih),
  };
}

/** Metinde bu video kimliği tam olarak geçiyor mu? (`v-2026-12-16-1`, `v-2026-12-16-11` içinde sayılmaz.) */
export function videoGeciyor(metin: string, videoId: string): boolean {
  return new RegExp(`(?<![\\w-])${videoId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(metin);
}

/** Onay listesinde kararı olup tercihler dosyasına henüz işlenmemiş videolar; şef listeyi okumadan işleyebilsin diye notuyla. */
export function islenmemisKararlar(videolar: any[], tercihMd: string): string[] {
  return videolar
    .filter((v) => v?.karar && v?.video_id && !videoGeciyor(tercihMd, String(v.video_id)))
    .map((v) => `${v.video_id} ${v.durum === "reddedildi" ? "ret" : "onay"} (${String(v.karar.zaman ?? "").slice(0, 10)}) "${v.baslik ?? ""}"${v.karar.not ? ` not: "${v.karar.not}"` : " notsuz"}`);
}
