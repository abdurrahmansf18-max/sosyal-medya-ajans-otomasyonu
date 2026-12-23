import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { veriYolu } from "./dosya";
import { yapilandirma } from "./yapilandirma";

/**
 * Şefin yaşayan hafızasının (veri/hafiza/) okunur hâli: panelin Hafıza ekranı için. Yalnızca okur;
 * hafızayı şef yazar (kullanıcı şefe "kaydet", "değiştir", "kaldır" der). Dosya adları ve tablo
 * biçimi ekranda gösterilmez.
 */

export type KayitTuru = "hedef" | "tercih" | "ekip";

export interface HafizaKaydi {
  tur: KayitTuru;
  /** Kaydın tarihi (YYYY-AA-GG; birden fazlaysa sonuncusu). */
  tarih: string;
  metin: string;
  /** Kullanıcıya gösterilen durum adı (ör. "Geçerli", "Değiştirildi"). */
  durum: string;
  /** Durumun ayrıntısı (ör. değiştirilen kaydın yerine geçen). */
  durumAyrinti?: string;
  /** Kaydın nereden geldiği (ör. "Sohbette söylendi · «müzik az olsun»"). */
  kaynak?: string;
  /** Kayıt bir konuşmadan geldiyse o konuşma (ekranda kimlik yerine bağlantı olur). */
  sohbet_id?: string;
  gecerlilik?: string;
  alanlar?: string;
  /** Ekip talebinde: neden şefte uygulanmadı. */
  neden?: string;
  /** Kapanmış ve arşive taşınmış kayıt. */
  arsivde?: boolean;
}

export interface KonuOzeti {
  tarih: string;
  alan: string;
  baslik: string;
  durum?: string;
}

export interface SohbetOzeti {
  sohbet_id: string;
  baslik: string;
  ozet: string;
  zaman: string;
}

export interface HafizaGorunumu {
  mevcut: boolean;
  hedefler: HafizaKaydi[];
  tercihler: HafizaKaydi[];
  sorulacaklar: HafizaKaydi[];
  ekip: HafizaKaydi[];
  gecmis: HafizaKaydi[];
  /** Not yazılmadan onaylanan videoların kaydı: tercih değildir, ajanlara uygulanmaz. */
  onaylar: HafizaKaydi[];
  konular: { toplam: number; alanlar: { alan: string; sayi: number }[]; son: KonuOzeti[] };
  sohbetler: SohbetOzeti[];
}

/** Markdown tablolarını başlık adıyla okur; kaçışlı dikey çizgi (`\|`) hücreyi bölmez. */
export function tabloOku(md: string): Record<string, string>[] {
  const kayitlar: Record<string, string>[] = [];
  let basliklar: string[] | undefined;
  for (const ham of md.split("\n")) {
    const s = ham.trim();
    if (!s.startsWith("|") || !s.endsWith("|")) {
      basliklar = undefined;
      continue;
    }
    const h = s
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((x) => x.trim().replaceAll("\\|", "|"));
    if (!basliklar) basliklar = h;
    else if (!h.every((x) => /^:?-+:?$/.test(x))) kayitlar.push(Object.fromEntries(basliklar.map((b, i) => [b, h[i] ?? ""])));
  }
  return kayitlar;
}

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/** "2026-12-21" → "21 Aralık" (yıl bu yıl değilse eklenir); metindeki bütün tarihler çevrilir. */
export function tarihleriOkunur(metin: string, buYil = new Date().getFullYear()): string {
  // Video kimliğindeki tarih (v-2026-12-05-1) çevrilmez.
  return metin.replace(/(?<![\w-])(\d{4})-(\d{2})-(\d{2})(?![\w-])/g, (_t, y, a, g) => `${Number(g)} ${AYLAR[Number(a) - 1] ?? a}${Number(y) === buYil ? "" : ` ${y}`}`);
}

const sonTarih = (m: string) => m.match(/\d{4}-\d{2}-\d{2}/g)?.sort().at(-1) ?? "";

/** Durum sütunu → gösterilecek ad, ayrıntı ve kaydın yeri. */
export function durumCoz(durum: string, tur: KayitTuru): { ad: string; ayrinti?: string; yer: "gecerli" | "sorulacak" | "ekip" | "gecmis" } {
  const d = durum.trim();
  const k = d.toLocaleLowerCase("tr");
  const ayrinti = /\((.*)\)\s*$/.exec(d)?.[1]?.trim();
  const ayr = ayrinti ? { ayrinti: tarihleriOkunur(ayrinti) } : {};
  if (tur === "ekip") {
    if (k.startsWith("uygulandı")) return { ad: "Uygulandı", ...ayr, yer: "ekip" };
    if (k.startsWith("reddedildi")) return { ad: "Reddedildi", ...ayr, yer: "ekip" };
    if (k.startsWith("ekipte")) return { ad: "Ekip ele aldı", yer: "ekip" };
    return { ad: "Ekibe iletildi", yer: "ekip" };
  }
  if (k.startsWith("aktif") || !k) return { ad: "Geçerli", yer: "gecerli" };
  if (k.startsWith("doğrulanmamış")) return { ad: "Sana sorulacak", ...ayr, yer: "sorulacak" };
  if (k.startsWith("çelişki")) return { ad: "Çelişkili, sorulacak", ...ayr, yer: "sorulacak" };
  if (k.startsWith("değiştirildi")) return { ad: "Değiştirildi", ...ayr, yer: "gecmis" };
  if (k.startsWith("kaldırıldı")) return { ad: "Kaldırıldı", ...ayr, yer: "gecmis" };
  if (k.startsWith("süresi doldu")) return { ad: "Süresi doldu", yer: "gecmis" };
  if (k.startsWith("bilgi")) return { ad: "Bilgi", yer: "gecmis" };
  if (k.startsWith("ekip talebi")) return { ad: "Ekibe iletildi", yer: "gecmis" };
  return { ad: d, yer: "gecmis" };
}

const KAYNAK_ADI: Record<string, string> = {
  konuşma: "Sohbette söylendi",
  onay: "Video onayı",
  ret: "Video reddi",
  not: "Üretim notu",
  kaynak: "Verilen kaynak",
};

/** Video (v-…), konuşma (s-…) ve çalıştırma kimliği. */
const KIMLIK = /(?<![\w-])(?:[vs]-)?\d{4}-\d{2}-\d{2}-\d+(?![\w-])(?:\s*,\s*)?/g;
const SOHBET_KIMLIGI = /(?<![\w-])s-\d{4}-\d{2}-\d{2}-\d+(?![\w-])/;

/** Dayanak / Kaynak sütunu → okunur metin ("konuşma · 2026-12-21 · "…"" → "Sohbette söylendi · «…»"). */
export function kaynakMetni(ham: string): string | undefined {
  const s = ham.trim();
  if (!s || s === "—") return undefined;
  const parcalar = s.split(/\s+·\s+/);
  const ilk = parcalar[0].toLocaleLowerCase("tr");
  const ad = KAYNAK_ADI[ilk];
  const kalan = (ad ? parcalar.slice(1) : parcalar)
    .filter((p) => !(ad === "Sohbette söylendi" && /^\d{4}-\d{2}-\d{2}$/.test(p))) // tarih zaten kayıtta
    // Video, çalıştırma ve konuşma kimliği gösterilmez (konuşmaya ekranda bağlantı verilir).
    .map((p) => (/^".*"$/.test(p) ? p : p.replace(KIMLIK, "").replace(/^[\s,;:]+|[\s,;:]+$/g, "")))
    .filter(Boolean)
    .map((p) => p.replace(/^"(.*)"$/, "«$1»"));
  return tarihleriOkunur([ad, ...kalan].filter(Boolean).join(" · "));
}

/** Not yazılmadan verilmiş onay: Dayanak yalnızca "onay" ve video kimlikleri (veya tarih) içerir (orkestrator/src/baglam-ozeti.ts ile aynı). */
const NOTSUZ_ONAY = /^onay(?:\s*[·,;:]\s*(?:v-[\w-]+|\d{4}-\d{2}-\d{2}))+\s*$/i;

/** Tek bir hafıza dosyasının kayıtları. */
export function kayitlariOku(md: string, tur: KayitTuru, arsivde = false): (HafizaKaydi & { yer: string })[] {
  const sutun = { hedef: "Hedef", tercih: "Tercih", ekip: "Talep" }[tur];
  return tabloOku(md)
    .filter((s) => s[sutun] && s[sutun] !== "—" && !/^—\s*\(/.test(s[sutun]))
    .map((s) => {
      const { ad, ayrinti, yer: durumYeri } = durumCoz(s.Durum ?? "", tur);
      const kaynak = kaynakMetni(s.Dayanak ?? s.Kaynak ?? "");
      // Notsuz onay satırı (eski kurala göre "aktif" yazılmış olsa da) tercih değildir; ayrı listede durur.
      const onay = tur === "tercih" && (ad === "Bilgi" || (durumYeri === "gecerli" && NOTSUZ_ONAY.test((s.Dayanak ?? "").trim())));
      const yer = onay ? "onaylar" : arsivde ? "gecmis" : durumYeri;
      return {
        tur,
        tarih: sonTarih(s.Tarih ?? ""),
        metin: s[sutun],
        durum: ad,
        ...(ayrinti ? { durumAyrinti: ayrinti } : {}),
        ...(kaynak ? { kaynak } : {}),
        ...(SOHBET_KIMLIGI.test(s.Dayanak ?? s.Kaynak ?? "") ? { sohbet_id: SOHBET_KIMLIGI.exec(s.Dayanak ?? s.Kaynak ?? "")![0] } : {}),
        ...(s["Geçerlilik"] ? { gecerlilik: tarihleriOkunur(s["Geçerlilik"]) } : {}),
        ...(s["Etkilediği alanlar"] && s["Etkilediği alanlar"] !== "—" ? { alanlar: s["Etkilediği alanlar"] } : {}),
        ...(s["Neden şefte uygulanmadı"] ? { neden: s["Neden şefte uygulanmadı"] } : {}),
        ...(arsivde ? { arsivde: true } : {}),
        yer,
        bitis: sonTarih(s["Geçerlilik"] ?? ""),
      };
    });
}

const yeniOnce = (a: HafizaKaydi, b: HafizaKaydi) => b.tarih.localeCompare(a.tarih);
const sade = ({ yer: _y, bitis: _b, ...k }: HafizaKaydi & { yer?: string; bitis?: string }): HafizaKaydi => k;

/** Hafıza dosyalarının metinlerinden ekran görünümü. `bugun`: geçerliliği dolmuş hedefleri ayırmak için. */
export function hafizaGorunumu(
  m: { hedefler?: string; tercihler?: string; ekip?: string; arsiv?: { tur: KayitTuru; metin: string }[]; konuGecmisi?: unknown; sohbetler?: SohbetOzeti[] },
  bugun: string,
): HafizaGorunumu {
  const hepsi = [
    ...kayitlariOku(m.hedefler ?? "", "hedef"),
    ...kayitlariOku(m.tercihler ?? "", "tercih"),
    ...kayitlariOku(m.ekip ?? "", "ekip"),
    ...(m.arsiv ?? []).flatMap((a) => kayitlariOku(a.metin, a.tur, true)),
  ].map((k) => {
    // Durumu hâlâ "aktif" ama geçerlilik tarihi geçmiş hedef: şef henüz kapatmadı, uygulanmaz.
    if (k.tur === "hedef" && k.yer === "gecerli" && (k as any).bitis && (k as any).bitis < bugun) return { ...k, durum: "Süresi doldu", yer: "gecmis" };
    return k;
  });
  const yerde = (yer: string, tur?: KayitTuru) => hepsi.filter((k) => k.yer === yer && (!tur || k.tur === tur)).sort(yeniOnce).map(sade);
  const ekipSirasi = (k: HafizaKaydi) => (k.durum === "Ekibe iletildi" || k.durum === "Ekip ele aldı" ? 0 : 1);

  const konuListesi: any[] = Array.isArray((m.konuGecmisi as any)?.konular) ? (m.konuGecmisi as any).konular : [];
  const alanSayilari = new Map<string, number>();
  for (const k of konuListesi) alanSayilari.set(String(k?.alan ?? "diğer"), (alanSayilari.get(String(k?.alan ?? "diğer")) ?? 0) + 1);

  return {
    mevcut: Boolean(m.hedefler || m.tercihler || m.ekip || konuListesi.length),
    hedefler: yerde("gecerli", "hedef"),
    tercihler: yerde("gecerli", "tercih"),
    sorulacaklar: yerde("sorulacak"),
    ekip: yerde("ekip").sort((a, b) => ekipSirasi(a) - ekipSirasi(b)),
    gecmis: yerde("gecmis"),
    onaylar: yerde("onaylar"),
    konular: {
      toplam: konuListesi.length,
      alanlar: [...alanSayilari].map(([alan, sayi]) => ({ alan, sayi })).sort((a, b) => b.sayi - a.sayi),
      son: konuListesi
        .slice(-8)
        .reverse()
        .map((k) => ({ tarih: String(k?.tarih ?? ""), alan: String(k?.alan ?? ""), baslik: String(k?.baslik ?? "—"), ...(k?.onay_durumu ? { durum: String(k.onay_durumu) } : {}) })),
    },
    sohbetler: m.sohbetler ?? [],
  };
}

async function oku(goreli: string): Promise<string | undefined> {
  const yol = veriYolu(yapilandirma().calismaDizini, goreli);
  if (!yol) return undefined;
  return readFile(yol, "utf8").catch(() => undefined);
}

/** Özeti olan son konuşmalar (kayıt turunda şefin yazdığı özetler), yeniden eskiye. */
async function sohbetOzetleri(sinir = 5): Promise<SohbetOzeti[]> {
  const klasor = veriYolu(yapilandirma().calismaDizini, "veri/sohbetler");
  if (!klasor) return [];
  const adlar = await readdir(klasor).catch(() => [] as string[]);
  const liste: SohbetOzeti[] = [];
  for (const ad of adlar.filter((a) => /^s-\d{4}-\d{2}-\d{2}-[1-9]\d*$/.test(a))) {
    try {
      const s = JSON.parse(await readFile(join(klasor, ad, "sohbet.json"), "utf8"));
      if (typeof s?.ozet === "string" && s.ozet.trim()) {
        liste.push({ sohbet_id: ad, baslik: String(s.baslik ?? "Konuşma"), ozet: s.ozet, zaman: String(s.son_mesaj_zamani ?? s.olusturma_zamani ?? "") });
      }
    } catch {
      // bozuk kayıt gösterilmez
    }
  }
  return liste.sort((a, b) => b.zaman.localeCompare(a.zaman)).slice(0, sinir);
}

/** Bugünün tarihi İstanbul saatine göre (panel konteynerinde saat dilimi ayarlı olmayabilir). */
const bugunIstanbul = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

export async function hafizaOku(): Promise<HafizaGorunumu> {
  const [hedefler, tercihler, ekip, arsivHedef, arsivTercih, arsivEkip, konuMetni, sohbetler] = await Promise.all([
    oku("veri/hafiza/hedefler.md"),
    oku("veri/hafiza/kullanici-tercihleri.md"),
    oku("veri/hafiza/ekip-talepleri.md"),
    oku("veri/hafiza/arsiv/hedefler.md"),
    oku("veri/hafiza/arsiv/kullanici-tercihleri.md"),
    oku("veri/hafiza/arsiv/ekip-talepleri.md"),
    oku("veri/hafiza/konu-gecmisi.json"),
    sohbetOzetleri(),
  ]);
  let konuGecmisi: unknown;
  try {
    konuGecmisi = konuMetni ? JSON.parse(konuMetni) : undefined;
  } catch {
    konuGecmisi = undefined;
  }
  const arsiv = (
    [
      ["hedef", arsivHedef],
      ["tercih", arsivTercih],
      ["ekip", arsivEkip],
    ] as [KayitTuru, string | undefined][]
  )
    .filter(([, metin]) => metin)
    .map(([tur, metin]) => ({ tur, metin: metin! }));
  return hafizaGorunumu({ hedefler, tercihler, ekip, arsiv, konuGecmisi, sohbetler }, bugunIstanbul());
}
