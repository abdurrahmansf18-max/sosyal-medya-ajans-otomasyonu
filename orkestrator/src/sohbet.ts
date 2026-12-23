import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ajanModelleriOku, sefModelArgumanlari } from "./ajan-modelleri.js";
import { tokenVeMaliyet } from "./akis.js";
import { AlanYonetimi, VARSAYILAN_ALAN, type AlanKarti } from "./alanlar.js";
import { acikSorular, hafizaDegisiklikleri, hedefleriOku, IZLENEN_HAFIZA, tercihleriOku } from "./baglam-ozeti.js";
import { claudeKotasi } from "./claude-kota.js";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import { kisalt } from "./olaylar.js";
import type { Dogrulayici } from "./sema.js";
import { claudeOrtam, type Yapilandirma } from "./yapilandirma.js";

/**
 * Şefle konuşma (sözleşme → "Panel ↔ orkestratör çalıştırıcısı" → "Şefle konuşma"). Her konuşma
 * veri/sohbetler/<sohbet_id>/ altındadır: sohbet.json (bilgi) ve mesajlar.jsonl (tek yazıcısı burası).
 * Şefin her yanıtı ayrı bir `claude -p` sürecidir; ikinci mesajdan itibaren aynı Claude Code oturumu
 * `--resume <oturum_id>` ile sürdürülür. Oturum kayıtları veri/sohbetler/.claude altında tutulur
 * (CLAUDE_CONFIG_DIR); böylece konteyner yeniden başlasa da konuşma kaldığı yerden sürer.
 *
 * Konuşmalar arası bellek: yeni konuşmanın ilk istemine hafızanın özeti ve son konuşmaların özetleri
 * eklenir; oturum kaydı bulunamazsa (ör. 90 günlük temizlik) şef konuşmayı özetinden ve son
 * mesajlarından sürdürür. Sessiz kalan konuşmalar için n8n "kayıt turu"nu tetikler: şef konuşmanın
 * bir kopyasında (--fork-session) atlanmış istekleri hafızaya işler ve konuşmanın özetini yazar.
 */

export const SOHBET_DESENI = /^s-\d{4}-\d{2}-\d{2}-[1-9]\d*$/;
const EN_UZUN_YANIT_MS = 10 * 60_000;
/** Kullanılmayan oturum kayıtları bu kadar gün sonra Claude Code tarafından silinir (varsayılan 30). */
export const OTURUM_SAKLAMA_GUN = 90;
/** Uzun konuşmada Claude Code bu token sayısında eski mesajları özetler (varsayılan pencere çok büyük). */
const OZET_PENCERESI = "150000";
/** Kayıt turu: konuşma bu kadar dakika sessiz kaldıysa ve son mesajı bu kadar günden yeniyse. */
export const KAYIT_SESSIZLIK_DK = 30;
const KAYIT_EN_ESKI_GUN = 7;
const KAYIT_AZAMI_TUR = 15;
const KAYIT_EN_COK_DENEME = 3;
/** Yeni konuşmanın istemine eklenen hazır bağlamın en uzun hâli (karakter). */
const BAGLAM_SINIRI = 4000;

export interface Sohbet {
  sohbet_id: string;
  olusturma_zamani: string;
  baslik?: string;
  oturum_id?: string;
  durum: "hazir" | "yanit_yaziliyor";
  son_mesaj_zamani?: string;
  mesaj_sayisi: number;
  /** Kayıt turunda şefin yazdığı kısa özet; yeni konuşmalara bağlam olarak verilir. */
  ozet?: string;
  ozet_zamani?: string;
}

export interface SohbetMesaji {
  zaman: string;
  tur: "kullanici" | "sef" | "arac" | "islem" | "uyari" | "bitti";
  metin: string;
  veri?: Record<string, unknown>;
}

export class SohbetHatasi extends Error {
  constructor(readonly kod: string, mesaj: string, readonly http: number) {
    super(mesaj);
  }
}

/** Süren yanıt. `yetki` yalnızca bu yanıtın Claude sürecine verilir ve yanıt bitince geçersizleşir. */
interface Yanit {
  iptal: AbortController;
  yetki: string;
  yaz?: (m: Omit<SohbetMesaji, "zaman">) => Promise<void>;
}

/** Bir `claude -p` sürecinden toplanan sonuç. */
interface SurecSonucu {
  kod: number | null;
  /** `system/init` satırı geldi mi? Gelmediyse süreç oturumu açamadan bitmiştir (ör. oturum kaydı yok). */
  basladi: boolean;
  oturum?: string;
  sonuc?: Record<string, unknown>;
  sonMetin?: string;
  hataMetni: string;
  hafizayaYazdi: boolean;
  sefMetinleri: string[];
}

/** Sohbette ve kayıt turunda izlenen hafıza dosyalarının o anki metni. */
type HafizaAnligi = Record<string, string>;

/** Karşılaştırma için sade metin: küçük harf, noktalama ve fazla boşluk yok. */
const sade = (metin: string) => metin.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Şefin baktığı dosyanın kullanıcıya gösterilen adı; yol ve dosya adı gösterilmez. */
const DOSYA_ADLARI: [RegExp, string][] = [
  [/^veri\/hafiza\/arsiv\//, "hafıza arşivi"],
  [/^veri\/hafiza\/hedefler\.md$/, "hafızadaki hedefler"],
  [/^veri\/hafiza\/kullanici-tercihleri\.md$/, "hafızadaki tercihler"],
  [/^veri\/hafiza\/ekip-talepleri\.md$/, "ekip talepleri"],
  [/^veri\/hafiza\/konu-gecmisi\.json$/, "işlenen konular"],
  [/^veri\/hafiza\/kaynaklar\//, "verilen kaynaklar"],
  [/^veri\/hafiza(\/|$)/, "hafıza"],
  [/^veri\/onay-listesi/, "onay listesi"],
  [/^veri\/oneriler/, "şefin önerileri"],
  [/^veri\/uretim-takvimi/, "üretim saatleri"],
  [/^veri\/yayin-takvimi/, "paylaşım saatleri"],
  [/(^|\/)ayarlar(\.test)?\.json$/, "ayarlar"],
  [/^veri\/calistirmalar(\/|$)/, "çalıştırma kayıtları"],
  [/^veri\/sohbetler(\/|$)/, "konuşma kayıtları"],
  [/^veri\/istatistik(\/|$)/, "izlenme istatistikleri"],
  [/^veri\/analiz(\/|$)/, "analiz raporları"],
  [/^\.claude\/agents\//, "ajan talimatları"],
  [/^\.claude\/skills\//, "beceri talimatı"],
  [/^context\//, "ajansın bilgi dosyaları"],
  [/^sozlesme\//, "veri biçimleri"],
  [/(^|\/)CLAUDE\.md$/, "şefin talimatı"],
];
export function dosyaAdi(yol: unknown): string {
  const y = String(yol ?? "").trim().replace(/^\/app\//, "").replace(/^\.\//, "");
  return DOSYA_ADLARI.find(([k]) => k.test(y))?.[1] ?? "dosyalar";
}

const ALT_AJANLAR: Record<string, string> = {
  konu: "Konu ajanı", senaryo: "Senaryo ajanı", dogrulama: "Doğrulama ajanı", "video-yonetmeni": "Video yönetmeni",
  threejs: "Three.js ajanı", yayin: "Yayın ajanı", analiz: "Analiz ajanı",
};
const AJANS_KOMUTLARI: Record<string, string> = {
  ayarlar: "Ayarlara bakılıyor", "ayar-degistir": "Ayar değişikliği isteniyor", calistir: "Çalıştırma isteniyor",
  "hafiza-hazirla": "Hafıza hazırlanıyor", "hafiza-esitle": "Hafıza eşitleniyor", "konu-ekle": "İşlenen konulara ekleniyor",
};
/** Komutun geçtiği ilk proje dosyası (veri/, ajan talimatları, ajans bilgisi). */
const KOMUTTAKI_YOL = /(?:\/app\/)?((?:veri|context|sozlesme|\.claude)\/[^\s"'|;&<>()]*|CLAUDE\.md|ayarlar\.json)/;
const YAZAN_KOMUT = /(?:^|[^2&>])>{1,2}\s*\S|\btee\b|\bsed\s+-i|\b(?:mv|cp|rm|mkdir|touch)\s/;

/**
 * Şefin kullandığı aracı konuşmada tek satırla gösterir (ör. "Okunuyor: onay listesi"). Satır her zaman
 * Türkçedir: şefin araca yazdığı açıklama (çoğu zaman İngilizce), komut, dosya yolu ve arama kalıbı gösterilmez.
 */
export function aracOzeti(ad: string, girdi: any): string {
  switch (ad) {
    case "Read":
    case "NotebookRead":
      return `Okunuyor: ${dosyaAdi(girdi?.file_path ?? girdi?.notebook_path)}`;
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return hafizayaYaziyor(ad, girdi) ? "Hafızaya yazılıyor" : `Yazılıyor: ${dosyaAdi(girdi?.file_path ?? girdi?.notebook_path)}`;
    case "Glob":
    case "Grep":
    case "LS":
      return girdi?.path ? `Aranıyor: ${dosyaAdi(girdi.path)}` : "Dosyalarda aranıyor";
    case "Bash": {
      // Sonucu çalıştırıcının "islem" satırı gösterir; komutun kendisi kullanıcıya gösterilmez.
      const komut = String(girdi?.command ?? "");
      const ajans = /^\s*ajans\s+([\w-]+)/.exec(komut)?.[1];
      if (ajans) return AJANS_KOMUTLARI[ajans] ?? "Ajans komutu çalıştırılıyor";
      if (hafizayaYaziyor(ad, girdi)) return "Hafızaya yazılıyor";
      const yol = KOMUTTAKI_YOL.exec(komut)?.[1];
      if (!yol) return "Komut çalıştırılıyor";
      return `${YAZAN_KOMUT.test(komut) ? "Yazılıyor" : "Okunuyor"}: ${dosyaAdi(yol)}`;
    }
    case "Skill":
      return (girdi?.skill ?? girdi?.command) === "hafiza" ? "Hafıza becerisi kullanılıyor" : "Beceri kullanılıyor";
    case "Agent":
    case "Task": {
      const ajan = ALT_AJANLAR[String(girdi?.subagent_type ?? "")];
      return ajan ? `${ajan} çağrıldı` : "Alt ajan çağrıldı";
    }
    case "WebFetch": {
      const site = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(String(girdi?.url ?? ""))?.[1];
      return site ? `Web sayfası okunuyor: ${site}` : "Web sayfası okunuyor";
    }
    case "WebSearch":
      return "Web'de aranıyor";
    case "TodoWrite":
      return "Yapılacaklar güncellendi";
    default:
      return "Araç kullanılıyor";
  }
}

/** Bu araç çağrısı veri/hafiza altına mı yazıyor? (Şefin kendisi veya bir alt ajanı.) */
export function hafizayaYaziyor(ad: string, girdi: any): boolean {
  if (["Write", "Edit", "MultiEdit"].includes(ad)) return /(^|\/)veri\/hafiza\//.test(String(girdi?.file_path ?? ""));
  if (ad === "Bash") return /(^|[\s/"'])veri\/hafiza\//.test(String(girdi?.command ?? ""));
  return false;
}

const KAYIT_FIILI = /(?<!\p{L})(kaydettim|kaydedildi|yazdım|ekledim|işledim|not ettim|not aldım|güncelledim|kaldırdım)(?!\p{L})/iu;

/** Şefin sözü hafızaya kaydettiğini söylüyor mu? ("Hafızaya ekledim", "Not ettim, hafızada…") */
export function kaydettiginiSoyluyor(metin: string): boolean {
  return metin.split(/(?<=[.!?\n])\s+/).some((c) => /hafıza/iu.test(c) && KAYIT_FIILI.test(c));
}

/** Hafıza değişikliklerini tek satıra sığdırır. */
function degisiklikSatiri(degisen: string[]): string {
  const ilk = degisen.slice(0, 5).join("; ");
  return degisen.length > 5 ? `${ilk}; ve ${degisen.length - 5} değişiklik daha` : ilk;
}

export class Sohbetler {
  readonly klasor: string;
  /** Claude Code oturum kayıtları (konuşmalar yeniden başlatmadan sonra --resume ile sürer). */
  readonly oturumKlasoru: string;
  private readonly surecler = new Map<string, Yanit>();
  private olusturmaSirasi: Promise<unknown> = Promise.resolve();
  /** sohbet.json'u okuyup yazan işler konuşma başına sırayla yürür (mesaj, yanıt sonu, kayıt turu). */
  private readonly kilitler = new Map<string, Promise<unknown>>();
  /** Süren kayıt turu (aynı anda en çok bir tane). */
  private kayit?: { sohbet_id: string; is: Promise<void>; iptal: AbortController };
  /** Başarısız kayıt turları: aynı son mesaj için en çok KAYIT_EN_COK_DENEME kez, arası açılarak denenir. */
  private readonly kayitHatalari = new Map<string, { son: string; sayi: number; sonraki: number }>();

  private readonly alanlar: AlanYonetimi;

  constructor(private readonly y: Yapilandirma, private readonly dogrulayici: Dogrulayici) {
    this.alanlar = new AlanYonetimi(y, dogrulayici);
    this.klasor = join(y.veriKlasoru, "sohbetler");
    this.oturumKlasoru = join(this.klasor, ".claude");
  }

  private sohbetKlasoru(id: string): string {
    if (!SOHBET_DESENI.test(id)) throw new SohbetHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
    return join(this.klasor, id);
  }

  mesajDosyasi(id: string): string {
    return join(this.sohbetKlasoru(id), "mesajlar.jsonl");
  }

  async oku(id: string): Promise<Sohbet> {
    try {
      return await jsonOku<Sohbet>(join(this.sohbetKlasoru(id), "sohbet.json"));
    } catch (hata) {
      if (hata instanceof SohbetHatasi) throw hata;
      throw new SohbetHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
    }
  }

  private sirayla<T>(id: string, is: () => Promise<T>): Promise<T> {
    const yeni = (this.kilitler.get(id) ?? Promise.resolve()).catch(() => undefined).then(is);
    const kuyruk = yeni.catch(() => undefined);
    this.kilitler.set(id, kuyruk);
    void kuyruk.then(() => {
      if (this.kilitler.get(id) === kuyruk) this.kilitler.delete(id);
    });
    return yeni;
  }

  private async kaydet(s: Sohbet): Promise<void> {
    const hata = this.dogrulayici.dogrula("sohbet", s);
    if (hata) throw new SohbetHatasi("SEMA_HATASI", `sohbet.json şemaya uymuyor: ${hata}`, 500);
    await jsonYaz(join(this.sohbetKlasoru(s.sohbet_id), "sohbet.json"), s);
  }

  /** Yeni konuşma: kimlik s-YYYY-AA-GG-<sıra>; aynı anda gelen isteklerde sıra çakışmaz. */
  async yeni(): Promise<Sohbet> {
    const is = this.olusturmaSirasi.then(async () => {
      await mkdir(this.klasor, { recursive: true });
      const gun = `s-${yerelTarih()}-`;
      const sira = (await readdir(this.klasor))
        .filter((a) => a.startsWith(gun) && SOHBET_DESENI.test(a))
        .map((a) => Number(a.slice(gun.length)))
        .reduce((a, b) => Math.max(a, b), 0);
      const s: Sohbet = { sohbet_id: `${gun}${sira + 1}`, olusturma_zamani: simdi(), durum: "hazir", mesaj_sayisi: 0 };
      await mkdir(this.sohbetKlasoru(s.sohbet_id), { recursive: true });
      await this.kaydet(s);
      return s;
    });
    this.olusturmaSirasi = is.catch(() => undefined);
    return is;
  }

  async liste(): Promise<Sohbet[]> {
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.klasor);
    } catch {
      return [];
    }
    const liste: Sohbet[] = [];
    for (const ad of adlar.filter((a) => SOHBET_DESENI.test(a))) {
      try {
        liste.push(await this.oku(ad));
      } catch {
        // bozuk kayıt listede gösterilmez
      }
    }
    return liste.sort((a, b) => (b.son_mesaj_zamani ?? b.olusturma_zamani).localeCompare(a.son_mesaj_zamani ?? a.olusturma_zamani));
  }

  async mesajlar(id: string): Promise<SohbetMesaji[]> {
    await this.oku(id);
    let metin = "";
    try {
      metin = await readFile(this.mesajDosyasi(id), "utf8");
    } catch {
      return [];
    }
    return metin.split("\n").filter((s) => s.trim()).map((s) => JSON.parse(s) as SohbetMesaji);
  }

  private async mesajYaz(id: string, m: Omit<SohbetMesaji, "zaman">): Promise<void> {
    const mesaj: SohbetMesaji = { zaman: simdi(), ...m };
    if (m.veri && Object.keys(m.veri).length === 0) delete mesaj.veri;
    await appendFile(this.mesajDosyasi(id), JSON.stringify(mesaj) + "\n", "utf8");
  }

  /** Çalıştırıcı yeniden başlarken yarım kalan yanıtları kapatır (konuşma bozulmaz, bir uyarı eklenir). */
  async kurtar(): Promise<string[]> {
    const kapatilan: string[] = [];
    for (const s of await this.liste()) {
      if (s.durum !== "yanit_yaziliyor") continue;
      await this.mesajYaz(s.sohbet_id, { tur: "uyari", metin: "Çalıştırıcı yeniden başlatıldı; yarım kalan yanıt kesildi. Mesajınızı yeniden gönderebilirsiniz." });
      await this.mesajYaz(s.sohbet_id, { tur: "bitti", metin: "Yanıt kesildi." });
      await this.kaydet({ ...s, durum: "hazir", mesaj_sayisi: s.mesaj_sayisi + 2, son_mesaj_zamani: simdi() });
      kapatilan.push(s.sohbet_id);
    }
    return kapatilan;
  }

  /**
   * Mesajı kaydeder ve şefin yanıtını arka planda başlatır (HTTP 202). Bir konuşmada aynı anda tek
   * yanıt yazılır; yanıt sürerken gelen mesaj 409 SOHBET_MESGUL alır.
   */
  async mesajGonder(id: string, metin: string): Promise<{ sohbet_id: string; sira: number }> {
    const modelArgumanlari = await sefModelArgumanlari(this.y, await ajanModelleriOku(this.y, this.dogrulayici), await this.genelKart());
    const temiz = metin.trim();
    if (!temiz) throw new SohbetHatasi("GECERSIZ_ISTEK", "Mesaj boş olamaz.", 422);
    if (temiz.length > 4000) throw new SohbetHatasi("GECERSIZ_ISTEK", "Mesaj en fazla 4000 karakter olabilir.", 422);
    return this.sirayla(id, async () => {
      const s = await this.oku(id);
      if (s.durum === "yanit_yaziliyor" || this.surecler.has(id)) {
        throw new SohbetHatasi("SOHBET_MESGUL", "Şef önceki mesaja yanıt yazıyor; bitince yeniden gönderin.", 409);
      }
      const sira = (await this.mesajlar(id)).length;
      await this.mesajYaz(id, { tur: "kullanici", metin: temiz });
      const guncel: Sohbet = {
        ...s,
        baslik: s.baslik ?? kisalt(temiz, 80),
        durum: "yanit_yaziliyor",
        mesaj_sayisi: s.mesaj_sayisi + 1,
        son_mesaj_zamani: simdi(),
      };
      await this.kaydet(guncel);
      const yanit: Yanit = { iptal: new AbortController(), yetki: randomBytes(24).toString("hex") };
      this.surecler.set(id, yanit);
      void this.yanitla(guncel, temiz, modelArgumanlari, yanit).finally(() => {
        if (this.surecler.get(id) === yanit) this.surecler.delete(id);
      });
      return { sohbet_id: id, sira };
    });
  }

  /** Genel ayarda seçili içerik alanının kartı; okunamazsa kartsız (yalnızca alt ajanların kendi talimatı). */
  private async genelKart(): Promise<AlanKarti | undefined> {
    try {
      const ayar = await jsonOku<any>(this.y.ayarlarDosyasi).catch(() => ({}));
      return (await this.alanlar.gecerli(ayar?.icerik_alani)).kart;
    } catch {
      return undefined;
    }
  }

  /** Hazır bağlam için içerik alanı satırı; yalnızca Bilim'den başka alan veya bekleyen taslak varsa. */
  private async alanSatiri(): Promise<string | undefined> {
    try {
      const [o, ayar] = await Promise.all([this.alanlar.ozet(), jsonOku<any>(this.y.ayarlarDosyasi).catch(() => ({}))]);
      const secili = ayar?.icerik_alani ?? VARSAYILAN_ALAN;
      if (o.alanlar.length <= 1 && !o.taslaklar.length && secili === VARSAYILAN_ALAN) return undefined;
      const ad = (id: string) => o.alanlar.find((a) => a.kart.alan_id === id)?.kart.ad ?? id;
      const parcalar = [
        `İçerik alanı (genel ayar): ${ad(secili)} (${secili})`,
        `alanlar: ${o.alanlar.map((a) => `${a.kart.alan_id} (${a.kart.ad}, ${a.durum === "acik" ? "açık" : "kapalı"})`).join(", ")}`,
        ...(o.taslaklar.length ? [`panelde onay bekleyen kart taslağı: ${o.taslaklar.map((t) => t.kart.ad).join(", ")}`] : []),
      ];
      return `${parcalar.join("; ")}.`;
    } catch {
      return undefined;
    }
  }

  /**
   * İstek, kullanıcının mesajına yazılmakta olan yanıttan mı geliyor? Üretimdeki şef bu yetkiye sahip değildir:
   * orada kullanıcı mesajı yoktur, değişiklik yalnızca öneri olabilir.
   */
  yetkiliMi(id: string | undefined, yetki: string | undefined): boolean {
    return Boolean(id && yetki) && this.surecler.get(id!)?.yetki === yetki;
  }

  /** Şefin dayanak gösterdiği söz, kullanıcının bu konuşmadaki bir mesajında geçiyor mu? */
  async kullaniciSoyledi(id: string, dayanak: string): Promise<boolean> {
    const aranan = sade(dayanak);
    return aranan.length > 0 && (await this.mesajlar(id)).some((m) => m.tur === "kullanici" && ` ${sade(m.metin)} `.includes(` ${aranan} `));
  }

  /** Süren yanıta çalıştırıcının yaptığı işlemi yazar (ör. değişen ayar): kullanıcı sonucu şefin sözünden değil buradan görür. */
  async islemYaz(id: string, metin: string, veri?: Record<string, unknown>): Promise<void> {
    await this.surecler.get(id)?.yaz?.({ tur: "islem", metin, ...(veri ? { veri } : {}) });
  }

  /**
   * Şefin konuşma istemi: çalıştırma değil, sohbet; CLAUDE.md → "Konuşma".
   * @param baglam Yeni oturumda verilen hazır bağlam (hafıza özeti, son konuşmalar; bkz. baglamMetni).
   */
  istem(s: Sohbet, metin: string, baglam?: string): string {
    return [
      `Sohbet modu: sohbet_id=${s.sohbet_id}, konuşma klasörü=veri/sohbetler/${s.sohbet_id}. Ayarlar dosyası: ${this.y.ayarlarDosyasi.replace(/^\/app\//, "")}.`,
      "Bu bir içerik çalıştırması değildir. CLAUDE.md → \"Konuşma\" bölümüne göre, Türkçe ve kısa yanıt ver. Yanıtına dosya yolu, dosya adı, kimlik (sohbet, çalıştırma, video) ve komut yazma; gündelik adlarını kullan.",
      ...(baglam ? [baglam] : []),
      `Mesaj: ${metin}`,
    ].join("\n");
  }

  /** @param modelArgumanlari Şefin model, effort ve alt ajan seçimi (ajan-modelleri.ts → sefModelArgumanlari). */
  argumanlar(s: Sohbet, metin: string, modelArgumanlari: string[], baglam?: string): string[] {
    const azamiTur = this.y.sohbetAzamiTur ?? 30;
    const a = ["-p", this.istem(s, metin, baglam), ...modelArgumanlari, ...this.ortakArgumanlar()];
    if (azamiTur > 0) a.push("--max-turns", String(azamiTur));
    if (s.oturum_id) a.push("--resume", s.oturum_id);
    return a;
  }

  private ortakArgumanlar(): string[] {
    return ["--permission-mode", this.y.izinModu, "--settings", this.y.izinDosyasi, "--output-format", "stream-json", "--verbose"];
  }

  private ortam(ek: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
    return claudeOrtam(this.y, {
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? OZET_PENCERESI,
      ...ek,
      CLAUDE_CONFIG_DIR: this.oturumKlasoru,
    });
  }

  /** Oturum klasörü ve onun ayarı: kullanılmayan oturumlar 30 değil OTURUM_SAKLAMA_GUN gün saklanır. Var olan ayara dokunmaz. */
  private async oturumHazirla(): Promise<void> {
    await mkdir(this.oturumKlasoru, { recursive: true });
    await writeFile(join(this.oturumKlasoru, "settings.json"), `${JSON.stringify({ cleanupPeriodDays: OTURUM_SAKLAMA_GUN }, null, 2)}\n`, { flag: "wx" }).catch(
      (h: NodeJS.ErrnoException) => {
        if (h.code !== "EEXIST") throw h;
      },
    );
  }

  private async hafizaAnligi(): Promise<HafizaAnligi> {
    const anlik: HafizaAnligi = {};
    for (const ad of Object.keys(IZLENEN_HAFIZA)) {
      anlik[ad] = await readFile(join(this.y.veriKlasoru, "hafiza", ad), "utf8").catch(() => "");
    }
    return anlik;
  }

  /**
   * Yeni Claude oturumuna verilen hazır bağlam: geçerli hedef ve tercihler, kullanıcıya sorulacaklar,
   * son konuşmaların özetleri. `devam` ise (oturum kaydı kaybolmuş konuşma) bu konuşmanın özeti ve son
   * mesajları da eklenir. Oturumu süren konuşmada boş döner: bağlam zaten oturumdadır.
   */
  async baglamMetni(s: Sohbet, devam = false): Promise<string | undefined> {
    if (s.oturum_id && !devam) return undefined;
    const hafiza = await this.hafizaAnligi();
    const hedefler = hedefleriOku(hafiza["hedefler.md"] ?? "", yerelTarih()).gecerli.slice(-10);
    const tercihler = tercihleriOku(hafiza["kullanici-tercihleri.md"] ?? "").aktif.slice(-15);
    const sorular = acikSorular(hafiza["hedefler.md"] ?? "", hafiza["kullanici-tercihleri.md"] ?? "").slice(-8);
    const digerleri = (await this.liste()).filter((d) => d.sohbet_id !== s.sohbet_id && d.ozet).slice(0, 3);
    const bolumler: string[] = [];
    const liste = (baslik: string, ogeler: string[]) => {
      if (ogeler.length) bolumler.push(`${baslik}:\n${ogeler.map((o) => `- ${kisalt(o, 300)}`).join("\n")}`);
    };
    if (devam) {
      const gecmis = (await this.mesajlar(s.sohbet_id)).filter((m) => m.tur === "kullanici" || m.tur === "sef");
      if (gecmis.at(-1)?.tur === "kullanici") gecmis.pop(); // şu anki mesaj istemin sonunda
      if (s.ozet) bolumler.push(`Bu konuşmanın özeti: ${s.ozet}`);
      liste(
        "Bu konuşmanın son mesajları",
        gecmis.slice(-10).map((m) => `${m.tur === "kullanici" ? "Kullanıcı" : "Şef"}: ${m.metin}`),
      );
    }
    const alanSatiri = await this.alanSatiri();
    if (alanSatiri) bolumler.push(alanSatiri);
    liste("Geçerli hedefler", hedefler);
    liste("Geçerli kullanıcı tercihleri", tercihler);
    liste("Kullanıcıya sorulacaklar (doğrulanmamış veya çelişkili; uygun anda sor)", sorular);
    liste(
      "Son konuşmaların özeti",
      digerleri.map((d) => `«${d.baslik ?? "Başlıksız konuşma"}» (${(d.son_mesaj_zamani ?? d.olusturma_zamani).slice(0, 10)}): ${d.ozet}`),
    );
    if (!bolumler.length) return undefined;
    let govde = bolumler.join("\n");
    if (govde.length > BAGLAM_SINIRI) govde = `${govde.slice(0, BAGLAM_SINIRI - 1)}…`;
    return [
      `--- Hazır bağlam (${devam ? "önceki oturum kaydı bulunamadı; konuşma buradan sürüyor" : "yeni konuşma"}; çalıştırıcı hazırladı, güncel ve tam hâli veri/hafiza dosyalarında) ---`,
      govde,
      "--- Hazır bağlam sonu ---",
    ].join("\n");
  }

  /** Bir `claude -p` sürecini çalıştırır ve akışını okur. `yaz` verilirse şefin sözü ve araçları konuşmaya yazılır. */
  private async surecCalistir(
    arg: string[],
    env: NodeJS.ProcessEnv,
    ham: NodeJS.WritableStream,
    iptal: AbortSignal,
    yaz?: (m: Omit<SohbetMesaji, "zaman">) => unknown,
  ): Promise<SurecSonucu> {
    const r: SurecSonucu = { kod: null, basladi: false, hataMetni: "", hafizayaYazdi: false, sefMetinleri: [] };
    const baslangic = new Date();
    const surec = spawn(this.y.claudeKomutu, arg, { cwd: this.y.ajansKlasoru, env, stdio: ["ignore", "pipe", "pipe"] });
    const durdur = () => surec.kill("SIGTERM");
    const zamanAsimi = setTimeout(durdur, EN_UZUN_YANIT_MS);
    iptal.addEventListener("abort", durdur);
    if (iptal.aborted) durdur();
    surec.stderr.on("data", (p) => (r.hataMetni = (r.hataMetni + p).slice(-2000)));
    const kota = claudeKotasi(this.y.veriKlasoru);
    createInterface({ input: surec.stdout }).on("line", (satir) => {
      ham.write(satir + "\n");
      let o: any;
      try {
        o = JSON.parse(satir);
      } catch {
        return;
      }
      void kota.gozle(o, new Date(), baslangic);
      if (o.type === "system" && o.subtype === "init") {
        r.basladi = true;
        if (o.session_id) r.oturum = o.session_id;
      }
      if (o.type === "assistant") {
        for (const p of o.message?.content ?? []) {
          if (p.type === "tool_use" && hafizayaYaziyor(p.name, p.input)) r.hafizayaYazdi = true;
          if (o.parent_tool_use_id) continue;
          if (p.type === "text" && p.text?.trim()) {
            r.sefMetinleri.push(p.text.trim());
            yaz?.({ tur: "sef", metin: p.text.trim() });
          }
          if (p.type === "tool_use") yaz?.({ tur: "arac", metin: aracOzeti(p.name, p.input), veri: { arac: p.name } });
        }
      }
      if (o.type === "result") {
        r.sonuc = { tur_sayisi: o.num_turns, sure_sn: Math.round((o.duration_ms ?? 0) / 1000), izin_reddi: (o.permission_denials ?? []).length, ...tokenVeMaliyet(o) };
        if (typeof o.result === "string" && !o.is_error) r.sonMetin = o.result;
        if (o.is_error) {
          r.sonuc.hata = true;
          yaz?.({ tur: "uyari", metin: `Şef yanıtı tamamlayamadı: ${kisalt(String(o.result ?? o.subtype ?? "hata"), 300)}` });
        }
      }
    });
    r.kod = await new Promise<number | null>((coz) => {
      surec.on("close", (k) => coz(k));
      surec.on("error", (e) => {
        r.hataMetni = String(e.message);
        coz(-1);
      });
    });
    clearTimeout(zamanAsimi);
    iptal.removeEventListener("abort", durdur);
    return r;
  }

  private async yanitla(s: Sohbet, metin: string, modelArgumanlari: string[], yanit: Yanit): Promise<void> {
    const id = s.sohbet_id;
    let yazilan = 0;
    let sirali: Promise<void> = Promise.resolve(); // satırlar geliş sırasıyla yazılır
    const yaz = (m: Omit<SohbetMesaji, "zaman">) => {
      yazilan++;
      return (sirali = sirali.then(() => this.mesajYaz(id, m)));
    };
    yanit.yaz = yaz;
    let oturum = s.oturum_id;
    let r: SurecSonucu | undefined;
    try {
      await this.oturumHazirla();
      // Bu konuşmanın kayıt turu sürüyorsa önce o biter: ikisi aynı hafıza dosyalarına yazabilir.
      if (this.kayit?.sohbet_id === id) {
        void yaz({ tur: "islem", metin: "Bu konuşmanın hafıza kaydı bitiyor; ardından şef yanıt yazacak." });
        await this.kayit.is.catch(() => undefined);
      }
      const once = await this.hafizaAnligi();
      const ham = createWriteStream(join(this.sohbetKlasoru(id), "claude-akisi.jsonl"), { flags: "a" });
      const env = this.ortam({ AJANS_SOHBET_ID: id, AJANS_SOHBET_YETKISI: yanit.yetki });
      r = await this.surecCalistir(this.argumanlar(s, metin, modelArgumanlari, await this.baglamMetni(s)), env, ham, yanit.iptal.signal, yaz);
      // Oturum kaydı yoksa (silinmiş veya taşınmış) konuşma yeni bir oturumda, özetinden ve son mesajlarından sürer.
      if (s.oturum_id && r.kod !== 0 && !r.basladi && !r.sonuc && !yanit.iptal.signal.aborted) {
        void yaz({ tur: "islem", metin: "Önceki oturum kaydı bulunamadı; şef bu konuşmayı özetinden ve son mesajlarından sürdürüyor." });
        const yeniOturum: Sohbet = { ...s };
        delete yeniOturum.oturum_id;
        r = await this.surecCalistir(
          this.argumanlar(yeniOturum, metin, modelArgumanlari, await this.baglamMetni(s, true)),
          env,
          ham,
          yanit.iptal.signal,
          yaz,
        );
      }
      ham.end();
      if (r.oturum) oturum = r.oturum;
      await sirali;
      if (r.kod !== 0 && !r.sonuc) void yaz({ tur: "uyari", metin: `Şef yanıt veremedi (çıkış ${r.kod}). ${kisalt(r.hataMetni, 300)}`.trim() });
      // Hafıza gerçekten değiştiyse kullanıcı bunu şefin sözünden değil çalıştırıcının satırından görür.
      const degisen = hafizaDegisiklikleri(once, await this.hafizaAnligi());
      if (r.hafizayaYazdi && degisen.length) {
        void yaz({ tur: "islem", metin: `Hafızaya kaydedildi: ${degisiklikSatiri(degisen)}`, veri: { hafiza: degisen } });
      } else if (!degisen.length && r.sefMetinleri.some(kaydettiginiSoyluyor)) {
        void yaz({
          tur: "uyari",
          metin: "Şef hafızaya kaydettiğini söyledi ama hafıza dosyalarında bir değişiklik görünmüyor. Önemliyse \"bunu hafızaya kaydet\" diye yeniden isteyin.",
        });
      }
    } catch (hata) {
      void yaz({ tur: "uyari", metin: `Şef yanıt veremedi: ${kisalt((hata as Error).message, 300)}` });
    }
    void yaz({ tur: "bitti", metin: "Yanıt tamamlandı.", veri: r?.sonuc ?? {} });
    await sirali;
    await this.sirayla(id, async () => {
      const guncel = await this.oku(id);
      // "hazir" yazılmadan önce bırakılır: dosyada "hazir" gören kullanıcının mesajı 409 almasın.
      this.surecler.delete(id);
      await this.kaydet({
        ...guncel,
        ...(oturum ? { oturum_id: oturum } : {}),
        durum: "hazir",
        mesaj_sayisi: guncel.mesaj_sayisi + yazilan,
        son_mesaj_zamani: simdi(),
      });
    });
  }

  /** Kayıt turunun şef istemi. Kullanıcıya gösterilmez; şefin son yanıtı konuşmanın özeti olarak saklanır. */
  kayitIstemi(s: Sohbet): string {
    return [
      `Kayıt turu: sohbet_id=${s.sohbet_id}. Bu konuşma bir süredir sessiz. Bu tur kullanıcıya gösterilmez; kimseye yanıt yazmıyorsun.`,
      "1. Bu konuşmada kullanıcının açıkça istediği, kararlaştırılan ya da kaydetmeni, değiştirmeni veya kaldırmanı istediği ama veri/hafiza dosyalarına henüz işlenmemiş bir şey varsa hafiza becerisiyle (güncelle) işle. Önce dosyaları oku; kayıtlı olanı yeniden yazma, kullanıcının söylemediği bir şeyi kaydetme.",
      "2. Kastı belirsiz kalmış ve kullanıcıya sorulmamış bir istek varsa kaydı `doğrulanmamış` durumuyla yaz; sonraki konuşmada sorulur.",
      "3. Ayar değiştirme, çalıştırma başlatma, video onaylama gibi hiçbir işlem yapma; `ajans` komutlarını kullanma.",
      "4. Son yanıtın yalnızca bu konuşmanın Türkçe özeti olsun, en çok 600 karakter: ne konuşuldu, ne kararlaştırıldı, ne açık kaldı. Başka bir şey yazma.",
    ].join("\n");
  }

  /** Kayıt turuna aday konuşma: hazır, oturumu var, en az KAYIT_SESSIZLIK_DK sessiz, son kayıttan sonra yeni mesajı var. */
  private async kayitAdayi(an: Date): Promise<Sohbet | undefined> {
    const simdiMs = an.getTime();
    const adaylar = (await this.liste()).filter((s) => {
      const son = Date.parse(s.son_mesaj_zamani ?? "");
      if (s.durum !== "hazir" || !s.oturum_id || this.surecler.has(s.sohbet_id) || Number.isNaN(son)) return false;
      if (son > simdiMs - KAYIT_SESSIZLIK_DK * 60_000 || son < simdiMs - KAYIT_EN_ESKI_GUN * 86_400_000) return false;
      if (s.ozet_zamani && Date.parse(s.ozet_zamani) >= son) return false;
      const h = this.kayitHatalari.get(s.sohbet_id);
      return !(h && h.son === s.son_mesaj_zamani && (h.sayi >= KAYIT_EN_COK_DENEME || simdiMs < h.sonraki));
    });
    return adaylar.sort((a, b) => Date.parse(a.son_mesaj_zamani!) - Date.parse(b.son_mesaj_zamani!))[0];
  }

  /**
   * Kayıt turu (n8n her dakika tetikler; çalıştırıcının kendi zamanlayıcısı yoktur). Hemen döner; uygun
   * bir konuşma varsa turu arka planda başlatır. Aynı anda en çok bir tur yürür.
   */
  async kayitTuruTetikle(an = new Date()): Promise<{ baslatilan?: string; suren?: string }> {
    const suren = () => this.kayit?.sohbet_id;
    if (suren()) return { suren: suren() };
    const s = await this.kayitAdayi(an);
    if (suren()) return { suren: suren() }; // aday aranırken başka bir tetikleme tur başlattı
    // Aday aranırken konuşmaya mesaj geldiyse tur başlamaz (kontrol ve kayıt arasında bekleme yok).
    if (!s || this.surecler.has(s.sohbet_id)) return {};
    const iptal = new AbortController();
    const is = this.kayitYap(s, iptal.signal)
      .then(() => void this.kayitHatalari.delete(s.sohbet_id))
      .catch((hata) => {
        const onceki = this.kayitHatalari.get(s.sohbet_id);
        const sayi = onceki && onceki.son === s.son_mesaj_zamani ? onceki.sayi + 1 : 1;
        this.kayitHatalari.set(s.sohbet_id, { son: s.son_mesaj_zamani!, sayi, sonraki: Date.now() + sayi * KAYIT_SESSIZLIK_DK * 60_000 });
        console.warn(`Kayıt turu başarısız (${s.sohbet_id}, ${sayi}. deneme): ${(hata as Error).message}`);
      })
      .finally(() => {
        if (this.kayit?.is === is) this.kayit = undefined;
      });
    this.kayit = { sohbet_id: s.sohbet_id, is, iptal };
    return { baslatilan: s.sohbet_id };
  }

  /** Süren kayıt turu bitene kadar bekler (testler ve kapanış için). */
  async kayitBitti(): Promise<void> {
    await this.kayit?.is;
  }

  private async kayitYap(s: Sohbet, iptal: AbortSignal): Promise<void> {
    const id = s.sohbet_id;
    await this.oturumHazirla();
    const modelArgumanlari = await sefModelArgumanlari(this.y, await ajanModelleriOku(this.y, this.dogrulayici), await this.genelKart());
    const once = await this.hafizaAnligi();
    const ham = createWriteStream(join(this.sohbetKlasoru(id), "kayit-turu-akisi.jsonl"), { flags: "a" });
    // Kopya oturum (--fork-session): konuşmanın kendi oturumu değişmez. Yetki verilmez: ayar değişikliği yapılamaz.
    const arg = ["-p", this.kayitIstemi(s), ...modelArgumanlari, ...this.ortakArgumanlar(), "--max-turns", String(KAYIT_AZAMI_TUR), "--resume", s.oturum_id!, "--fork-session"];
    const r = await this.surecCalistir(arg, this.ortam(), ham, iptal).finally(() => ham.end());
    const oturumYok = r.kod !== 0 && !r.basladi && !r.sonuc;
    if (!oturumYok && (r.kod !== 0 || !r.sonuc || r.sonuc.hata)) {
      throw new Error(`şef turu tamamlayamadı (çıkış ${r.kod}) ${kisalt(r.hataMetni, 200)}`.trim());
    }
    const ozet = oturumYok ? undefined : kisalt((r.sonMetin ?? "").trim(), 1000) || undefined;
    const degisen = r.hafizayaYazdi ? hafizaDegisiklikleri(once, await this.hafizaAnligi()) : [];
    await this.sirayla(id, async () => {
      const g = await this.oku(id);
      const zaman = simdi();
      if (degisen.length) {
        await this.mesajYaz(id, { tur: "islem", metin: `Kayıt turu: Hafızaya kaydedildi: ${degisiklikSatiri(degisen)}`, veri: { hafiza: degisen, kayit_turu: true } });
      }
      await this.kaydet({
        ...g,
        ...(ozet ? { ozet } : {}),
        ozet_zamani: zaman,
        ...(degisen.length ? { mesaj_sayisi: g.mesaj_sayisi + 1, son_mesaj_zamani: zaman } : {}),
      });
    });
  }

  /** Çalıştırıcı kapanırken süren yanıtları durdurur. */
  durdur(): void {
    for (const s of this.surecler.values()) s.iptal.abort();
    this.kayit?.iptal.abort();
  }
}
