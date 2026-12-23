import { access, readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { ajanKartMetni, kartIzinArgumanlari, yardimciTanimi, type AlanKarti } from "./alanlar.js";
import { baglantiAlanAdlari, kaynakKullanimi, kaynakListesiMetni, type KaynakKullanimSayisi, type KullaniciKaynagi } from "./kaynaklar.js";
import { jsonOku } from "./dosya.js";
import type { Dogrulayici } from "./sema.js";
import type { Yapilandirma } from "./yapilandirma.js";

/**
 * Ajanların modeli ve effort seviyesi (sözleşme → "Ayarlar" → "Ajan modelleri").
 * Seçim ayarlar.json → ajan_modelleri'nden, hangi mimaride kimin hangi modeli miras aldığı
 * sozlesme/ajan-mimarileri.json'dan gelir. Önbelleğe alınmaz: her çalıştırma ve her sohbet yanıtı
 * başlarken okunur, başlamış olanı değiştirmez.
 */
export interface AjanSecimi {
  model: string;
  effort: string;
}

export interface AjanModelleri {
  mimari: string;
  /** Şef dahil her ajanın geçerli seçimi ("sef", "konu", ...). */
  ajanlar: Record<string, AjanSecimi>;
  /** Ayar okunamadığı veya geçersiz olduğu için varsayılana dönüldüyse nedeni. */
  uyari?: string;
}

interface Secim {
  mimari: string;
  opus_effort: string;
  sonnet_effort: string;
  elle?: Record<string, Partial<AjanSecimi>>;
}

const MIMARI_ADI: Record<string, string> = { karma: "Karma", tam_opus: "Tam Opus" };

type Kaynak = Pick<Yapilandirma, "ajansKlasoru" | "ayarlarDosyasi" | "sozlesmeKlasoru" | "claudeModeli">;

export async function ajanModelleriOku(y: Kaynak, dogrulayici: Dogrulayici): Promise<AjanModelleri> {
  const { varsayilan, mimariler } = await jsonOku<{ varsayilan: Secim; mimariler: Record<string, Record<string, string>> }>(
    join(y.sozlesmeKlasoru, "ajan-mimarileri.json"),
  );
  let secim: Secim | undefined;
  let uyari: string | undefined;
  try {
    const ayar = await jsonOku<{ ajan_modelleri?: Secim }>(y.ayarlarDosyasi);
    const hata = dogrulayici.dogrula("ayarlar", ayar);
    if (hata) uyari = `ayarlar.json şemaya uymuyor: ${hata}`;
    else secim = ayar.ajan_modelleri;
  } catch (hata) {
    uyari = `ayarlar.json okunamadı: ${(hata as Error).message}`;
  }
  const s = secim ?? varsayilan;
  const ajanlar: Record<string, AjanSecimi> = {};
  for (const [ajan, miras] of Object.entries(mimariler[s.mimari])) {
    const model = s.elle?.[ajan]?.model ?? miras;
    ajanlar[ajan] = { model, effort: s.elle?.[ajan]?.effort ?? (model === "opus" ? s.opus_effort : s.sonnet_effort) };
  }
  // Panelden seçim yapılmadıysa şefin modeli CLAUDE_MODELI'dir.
  if (!secim) ajanlar.sef.model = y.claudeModeli;
  return { mimari: s.mimari, ajanlar, ...(uyari ? { uyari } : {}) };
}

/** Olay akışı için tek satır: "Ajan modelleri (Karma): sef opus/high, konu sonnet/medium, ...". */
export function modelOzeti(m: AjanModelleri): string {
  const liste = Object.entries(m.ajanlar).map(([ad, a]) => `${ad} ${a.model}/${a.effort}`).join(", ");
  return `Ajan modelleri (${MIMARI_ADI[m.mimari] ?? m.mimari}): ${liste}.`;
}

/** .claude/agents/<ad>.md (ön bilgi + istem) → Claude Code --agents biçimi; model ve effort ayarlardan gelir. */
export async function ajanTanimi(dosya: string, secim?: AjanSecimi): Promise<Record<string, unknown>> {
  const metin = await readFile(dosya, "utf8");
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(metin);
  if (!m) throw new Error(`Ajan tanımı okunamadı: ${dosya}`);
  const on: Record<string, string> = {};
  for (const satir of m[1].split("\n")) {
    const i = satir.indexOf(":");
    if (i > 0) on[satir.slice(0, i).trim()] = satir.slice(i + 1).trim();
  }
  const tanim: Record<string, unknown> = { description: on.description ?? "", prompt: m[2].trim() };
  if (on.tools) tanim.tools = on.tools.split(/,\s*/);
  if (on.model) tanim.model = on.model;
  return { ...tanim, ...secim };
}

/**
 * Şefin oturumunun (çalıştırma ve sohbet) model ve talimat argümanları. Alt ajan tanımları --agents ile verilir;
 * Claude Code'da bu tanımlar .claude/agents/ altındaki aynı adlı dosyaların yerine geçer. Ayarlarda
 * karşılığı olmayan ajan dosyası verilmez, kendi ön bilgisindeki modelle çalışır.
 *
 * `kart` (içerik alanı) verilirse: her alt ajanın talimatına kartın bölümü eklenir, kartın yardımcı ajanları
 * tanımlanır, kapalı ajanlar listeden çıkar ve Agent(<ad>) yasağıyla kapatılır (dosyası .claude/agents/'ta
 * durduğu için listeden çıkarmak yetmez), kaynak siteleri WebFetch izinlerine eklenir.
 *
 * `kaynaklar` (kullanıcının bu alana verdikleri) verilirse ve kart kullanıcı kaynaklarını kullanıyorsa: konu ajanının
 * talimatına liste eklenir, bağlantıların alan adları WebFetch izinlerine eklenir.
 */
export async function sefModelArgumanlari(
  y: Kaynak, m: AjanModelleri, kart?: AlanKarti,
  kaynaklar?: { liste: KullaniciKaynagi[]; kullanim: Map<string, KaynakKullanimSayisi> },
): Promise<string[]> {
  const kullaniciKaynaklari = kart && kaynaklar && kaynakKullanimi(kart) !== "ajanlar" ? kaynaklar : undefined;
  const klasor = join(y.ajansKlasoru, ".claude", "agents");
  const kapali = new Set<string>(kart?.ekip?.kapali ?? []);
  const tanimlar: Record<string, unknown> = {};
  for (const dosya of (await readdir(klasor).catch(() => [])).filter((d) => d.endsWith(".md")).sort()) {
    const ad = basename(dosya, ".md");
    if (!m.ajanlar[ad] || kapali.has(ad)) continue;
    const tanim = await ajanTanimi(join(klasor, dosya), m.ajanlar[ad]);
    if (kart) {
      const liste = ad === "konu" && kullaniciKaynaklari ? kaynakListesiMetni(kullaniciKaynaklari.liste, kullaniciKaynaklari.kullanim) : undefined;
      tanim.prompt = `${tanim.prompt}\n\n${ajanKartMetni(kart, ad, liste)}`;
    }
    tanimlar[ad] = tanim;
  }
  // Yardımcı ajanlar konu ajanının modeliyle çalışır (araştırma ve yazma işi; ayarlarda ayrı seçimi yoktur).
  const yardimciSecimi = m.ajanlar.konu ?? m.ajanlar.sef;
  for (const yardimci of kart?.ekip?.yardimci ?? []) tanimlar[yardimci.ad] = yardimciTanimi(yardimci, kart!, yardimciSecimi);
  const { model, effort } = m.ajanlar.sef;
  const argumanlar = ["--model", model, "--effort", effort];
  if (Object.keys(tanimlar).length > 0) argumanlar.push("--agents", JSON.stringify(tanimlar));
  // Şefin talimatı yalnızca şefe sistem istemi olarak verilir. Proje hafızası olarak yüklenseydi (varsayılan)
  // Claude Code onu her alt ajana da ekler, alt ajan "sen şefsin" diye başlardı; bu yüzden settings.json'da
  // claudeMdExcludes ile kapalıdır.
  const talimat = join(y.ajansKlasoru, "CLAUDE.md");
  if (await access(talimat).then(() => true, () => false)) argumanlar.push("--append-system-prompt-file", talimat);
  if (kart) argumanlar.push(...kartIzinArgumanlari(kart, baglantiAlanAdlari(kullaniciKaynaklari?.liste ?? [])));
  return argumanlar;
}
