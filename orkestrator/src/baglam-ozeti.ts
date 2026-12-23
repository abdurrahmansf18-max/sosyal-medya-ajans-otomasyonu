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

/**
 * Onay listesinde kararı olup tercihler dosyasına henüz işlenmemiş videolar; şef listeyi okumadan işleyebilsin diye notuyla.
 * Bilim dışındaki alanların videoları "[Alan: <kimlik>]" ile başlar: şef o karardan çıkan tercihi aynı etiketle yazar.
 */
export function islenmemisKararlar(videolar: any[], tercihMd: string): string[] {
  return videolar
    .filter((v) => v?.karar && v?.video_id && !videoGeciyor(tercihMd, String(v.video_id)))
    .map((v) => `${v.icerik_alani && v.icerik_alani !== "bilim" ? `[Alan: ${v.icerik_alani}] ` : ""}${v.video_id} ${v.durum === "reddedildi" ? "ret" : "onay"} (${String(v.karar.zaman ?? "").slice(0, 10)}) "${v.baslik ?? ""}"${v.karar.not ? ` not: "${v.karar.not}"` : " notsuz"}`);
}

/** Kullanıcıya sorulacak kayıtlar: `doğrulanmamış` ve `çelişki` durumlu hedef ve tercihler. */
export function acikSorular(hedefMd: string, tercihMd: string): string[] {
  const sorulacak = (s: Record<string, string>) => /^(doğrulanmamış|çelişki)/.test(durumu(s));
  return [
    ...tabloOku(hedefMd).filter((s) => s.Hedef && sorulacak(s)).map((s) => `Hedef: ${s.Hedef} (${s.Durum})`),
    ...tabloOku(tercihMd).filter((s) => s.Tercih && sorulacak(s)).map((s) => `Tercih: ${s.Tercih} (${s.Durum})`),
  ];
}

/** Konuşmada izlenen hafıza dosyaları ve her birinin kayıt sütunu. */
export const IZLENEN_HAFIZA: Record<string, [sutun: string, ad: string]> = {
  "hedefler.md": ["Hedef", "Hedef"],
  "kullanici-tercihleri.md": ["Tercih", "Tercih"],
  "ekip-talepleri.md": ["Talep", "Ekip talebi"],
};

const kisa = (m: string) => (m.length > 90 ? `${m.slice(0, 89)}…` : m);

function durumFiili(durum: string): string {
  const d = durum.toLowerCase();
  if (d.startsWith("kaldırıldı")) return "kaldırıldı";
  if (d.startsWith("değiştirildi")) return "değiştirildi";
  if (d.startsWith("süresi doldu")) return "süresi doldu";
  if (d.startsWith("aktif")) return "geçerli oldu";
  if (d.startsWith("çelişki")) return "çelişkili (sana sorulacak)";
  if (d.startsWith("doğrulanmamış")) return "sana sorulacak";
  return `durumu: ${durum}`;
}

/**
 * Hafıza dosyalarının iki hâli arasındaki kayıt değişiklikleri, kullanıcıya gösterilecek kısa cümlelerle
 * (ör. "Tercih eklendi: «Fon müziği az olsun»", "Hedef kaldırıldı: «…»"). Kayıt, tarih ve kayıt metniyle tanınır.
 */
export function hafizaDegisiklikleri(once: Record<string, string>, sonra: Record<string, string>): string[] {
  const sonuc: string[] = [];
  for (const [dosya, [sutun, ad]] of Object.entries(IZLENEN_HAFIZA)) {
    const anahtar = (s: Record<string, string>) => `${s.Tarih ?? ""}|${s[sutun]}`;
    const eski = new Map(tabloOku(once[dosya] ?? "").filter((s) => s[sutun]).map((s) => [anahtar(s), s]));
    for (const s of tabloOku(sonra[dosya] ?? "").filter((x) => x[sutun])) {
      const e = eski.get(anahtar(s));
      eski.delete(anahtar(s));
      const d = (s.Durum ?? "").toLowerCase();
      if (!e) sonuc.push(`${ad} eklendi: «${kisa(s[sutun])}»${d.startsWith("aktif") || !d ? "" : ` (${durumFiili(s.Durum)})`}`);
      else if ((e.Durum ?? "") !== (s.Durum ?? "")) sonuc.push(`${ad} ${durumFiili(s.Durum ?? "")}: «${kisa(s[sutun])}»`);
    }
    for (const s of eski.values()) sonuc.push(`${ad} silindi: «${kisa(s[sutun])}»`);
  }
  return sonuc;
}

/** Kapanmış kayıt durumları: ajanlar uygulamaz, bir süre sonra arşive taşınır. */
const KAPALI = /^(değiştirildi|süresi doldu|kaldırıldı|bilgi|uygulandı|reddedildi|ekip talebi)/;

/**
 * Kapanmış ve en son tarihi `sinir`dan eski tablo satırlarını ayırır (satırın biçimi korunur). Tablo
 * başlığı da döner: arşiv dosyası ilk kez oluşturulurken kullanılır.
 */
export function arsivlenecekler(md: string, sinir: string): { kalan: string; tasinan: string[]; baslik?: string } {
  const kalan: string[] = [];
  const tasinan: string[] = [];
  let basliklar: string[] | undefined;
  let baslik: string | undefined;
  for (const satir of md.split("\n")) {
    const s = satir.trim();
    if (!s.startsWith("|") || !s.endsWith("|")) {
      basliklar = undefined;
      kalan.push(satir);
      continue;
    }
    const h = s.slice(1, -1).split(/(?<!\\)\|/).map((x) => x.trim());
    if (!basliklar) {
      basliklar = h;
      baslik ??= satir;
    } else if (h.every((x) => /^:?-+:?$/.test(x))) {
      if (baslik && !baslik.includes("\n")) baslik += `\n${satir}`;
    } else {
      const kayit = Object.fromEntries(basliklar.map((b, i) => [b, h[i] ?? ""]));
      const sonTarih = satir.match(/\d{4}-\d{2}-\d{2}/g)?.sort().at(-1);
      if (KAPALI.test(durumu(kayit)) && sonTarih && sonTarih < sinir) {
        tasinan.push(satir);
        continue;
      }
    }
    kalan.push(satir);
  }
  return { kalan: kalan.join("\n"), tasinan, ...(baslik ? { baslik } : {}) };
}

/** Not yazılmadan verilmiş onay: Dayanak yalnızca "onay" ve video kimlikleri (veya tarih) içerir. */
export const NOTSUZ_ONAY = /^onay(?:\s*[·,;:]\s*(?:v-[\w-]+|\d{4}-\d{2}-\d{2}))+\s*$/i;

/**
 * Eski kurala göre `aktif` yazılmış notsuz onay satırlarını `bilgi` yapar (hafiza becerisi → "Notsuz
 * kararlar"). Bu satırlar tercih değildir; ajanlara ve şefin hazır bağlamına tercih diye gitmesin.
 * Satırın diğer hücrelerine dokunulmaz.
 */
export function notsuzOnaylariAyir(md: string): { metin: string; degisen: number } {
  let basliklar: string[] | undefined;
  let degisen = 0;
  const satirlar = md.split("\n").map((satir) => {
    const s = satir.trim();
    if (!s.startsWith("|") || !s.endsWith("|")) {
      basliklar = undefined;
      return satir;
    }
    const h = s.slice(1, -1).split(/(?<!\\)\|/).map((x) => x.trim());
    if (!basliklar) {
      basliklar = h;
      return satir;
    }
    const durum = basliklar.indexOf("Durum");
    const dayanak = basliklar.indexOf("Dayanak");
    if (durum < 0 || dayanak < 0 || h[durum]?.toLowerCase() !== "aktif" || !NOTSUZ_ONAY.test(h[dayanak] ?? "")) return satir;
    const parcalar = satir.split(/(?<!\\)\|/);
    parcalar[durum + 1] = parcalar[durum + 1].replace(/aktif/i, "bilgi");
    degisen++;
    return parcalar.join("|");
  });
  return { metin: satirlar.join("\n"), degisen };
}
