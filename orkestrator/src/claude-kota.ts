/**
 * Claude aboneliğinin kullanım kotası: 5 saatlik ve haftalık pencere. Claude Code her oturumun başında ve kullanım
 * yüzdesi değiştikçe stream-json akışına `rate_limit_event` yazar; `rate_limit_info.unifiedWindows` iki pencereyi de
 * taşır (`utilization` 0-1 oran, `resetsAt` saniye). Olay sınır dolmadan da gelir (2.1.314, gerçek kayıtlarda 274
 * olayın 273'ü "allowed"), ama yalnızca Claude çalışırken. Olayda zaman yoktur: okunma anı olayın geldiği andır.
 *
 * Çalıştırıcı (üretim, analiz) ve şef sohbeti her satırı buraya verir; son bilgi `veri/claude-kota.json`'da durur
 * (şema `claude-kota`). Kota hesabın tümüne aittir: aynı hesaptaki başka Claude kullanımı da düşürür.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { acilisAni } from "./claude-siniri.js";
import { jsonOku, jsonYaz, simdi } from "./dosya.js";

export type PencereAdi = "bes_saat" | "haftalik";

export interface KotaPenceresi {
  /** Pencerede kullanılan pay, 0-100. */
  kullanim_yuzde: number;
  /** Pencerenin yenileneceği an (ISO). */
  yenilenme: string;
  /** normal; yaklasti (Claude uyarısı); dolu (sınır). */
  durum: "normal" | "yaklasti" | "dolu";
  /** Bu değerin okunduğu an (ISO). */
  okunma: string;
}

export interface ClaudeKota {
  pencereler: Partial<Record<PencereAdi, KotaPenceresi>>;
  /** Herhangi bir pencerenin en son okunduğu an. Hiç okunmadıysa yok. */
  son_okuma?: string;
  /** Claude hesabının panelden en son değiştirildiği an: bundan önce başlamış Claude süreçlerinin satırları yazılmaz. */
  hesap_degisimi?: string;
}

const PENCERELER: Record<string, PencereAdi> = { five_hour: "bes_saat", seven_day: "haftalik" };

/** Olaydaki oran (0-1) → yüzde, bir ondalık. */
function yuzde(oran: unknown): number | undefined {
  if (typeof oran !== "number" || !Number.isFinite(oran) || oran < 0) return undefined;
  return Math.min(100, Math.round(oran * 1000) / 10);
}

function durumu(status: unknown, kullanim: number): KotaPenceresi["durum"] {
  if (status === "rejected" || kullanim >= 100) return "dolu";
  return status === "allowed_warning" ? "yaklasti" : "normal";
}

/** stream-json satırından kota bilgisi; `rate_limit_event` değilse veya pencere okunamazsa null. */
export function kotaOlayi(o: any, an = new Date()): ClaudeKota["pencereler"] | null {
  if (!o || typeof o !== "object" || o.type !== "rate_limit_event") return null;
  const b = o.rate_limit_info ?? {};
  const okunma = simdi(an);
  const sonuc: ClaudeKota["pencereler"] = {};
  const pencereler = b.unifiedWindows && typeof b.unifiedWindows === "object" ? b.unifiedWindows : {};
  for (const [ad, hedef] of Object.entries(PENCERELER)) {
    const p = pencereler[ad];
    const kullanim = yuzde(p?.utilization);
    const yenilenme = acilisAni(p?.resetsAt);
    if (kullanim === undefined || !yenilenme) continue;
    // Pencerenin kendi durumu yoksa olayın durumu yalnızca adı geçen pencereye aittir.
    const status = p.status ?? (b.rateLimitType === ad ? b.status : undefined);
    sonuc[hedef] = { kullanim_yuzde: kullanim, yenilenme: simdi(new Date(yenilenme)), durum: durumu(status, kullanim), okunma };
  }
  // unifiedWindows vermeyen sürümler: yalnızca olayın adını verdiği pencere bilinir.
  const ad = PENCERELER[b.rateLimitType];
  if (ad && !sonuc[ad]) {
    const yenilenme = acilisAni(b.resetsAt);
    const kullanim = yuzde(b.utilization) ?? (b.status === "rejected" ? 100 : undefined);
    if (yenilenme && kullanim !== undefined) {
      sonuc[ad] = { kullanim_yuzde: kullanim, yenilenme: simdi(new Date(yenilenme)), durum: durumu(b.status, kullanim), okunma };
    }
  }
  return Object.keys(sonuc).length ? sonuc : null;
}

/** Her pencerede daha yeni okunanı tutar. */
export function kotaBirlestir(eski: ClaudeKota | null, yeni: ClaudeKota["pencereler"]): ClaudeKota {
  const pencereler: ClaudeKota["pencereler"] = { ...(eski?.pencereler ?? {}) };
  for (const [ad, p] of Object.entries(yeni) as [PencereAdi, KotaPenceresi][]) {
    const e = pencereler[ad];
    if (!e || Date.parse(p.okunma) >= Date.parse(e.okunma)) pencereler[ad] = p;
  }
  const anlar = Object.values(pencereler).map((p) => p!.okunma).sort();
  return {
    pencereler,
    ...(anlar.length ? { son_okuma: anlar[anlar.length - 1] } : {}),
    ...(eski?.hesap_degisimi ? { hesap_degisimi: eski.hesap_degisimi } : {}),
  };
}

/** Bir akış dosyasındaki son kota olayı ve okunma anı (önceki satırın zamanı, yoksa sonrakinin, yoksa dosyanın). */
function dosyadakiSonOlay(metin: string, dosyaZamani: Date): ClaudeKota["pencereler"] | null {
  const satirlar = metin.split("\n");
  const zamani = (s: string): number | undefined => {
    const m = /"timestamp"\s*:\s*"([^"]+)"/.exec(s);
    const t = m ? Date.parse(m[1]) : NaN;
    return Number.isFinite(t) ? t : undefined;
  };
  for (let i = satirlar.length - 1; i >= 0; i--) {
    if (!satirlar[i].includes('"rate_limit_event"')) continue;
    let o: any;
    try {
      o = JSON.parse(satirlar[i]);
    } catch {
      continue;
    }
    let an: number | undefined;
    for (let j = i - 1; j >= 0 && an === undefined; j--) an = zamani(satirlar[j]);
    for (let j = i + 1; j < satirlar.length && an === undefined; j++) an = zamani(satirlar[j]);
    const p = kotaOlayi(o, new Date(an ?? dosyaZamani.getTime()));
    if (p) return p;
  }
  return null;
}

/**
 * Kayıt dosyası yoksa (ilk kurulum) son Claude akışlarından son kota bilgisini bulur: üretim, analiz ve sohbet
 * akışlarının en yeni 10'una bakar.
 */
export async function gecmistenBul(veriKlasoru: string): Promise<ClaudeKota | null> {
  const dosyalar: string[] = [];
  for (const [ust, adlar] of [["calistirmalar", ["claude-akisi.jsonl"]], ["sohbetler", ["claude-akisi.jsonl", "kayit-turu-akisi.jsonl"]]] as const) {
    const klasorler = await readdir(join(veriKlasoru, ust)).catch(() => [] as string[]);
    for (const k of klasorler) for (const ad of adlar) dosyalar.push(join(veriKlasoru, ust, k, ad));
  }
  const zamanli = (await Promise.all(dosyalar.map(async (d) => ({ d, z: await stat(d).then((s) => s.mtime, () => null) }))))
    .filter((x): x is { d: string; z: Date } => x.z !== null)
    .sort((a, b) => b.z.getTime() - a.z.getTime())
    .slice(0, 10);
  let kota: ClaudeKota | null = null;
  for (const { d, z } of zamanli) {
    const p = dosyadakiSonOlay(await readFile(d, "utf8").catch(() => ""), z);
    if (p) kota = kotaBirlestir(kota, p);
  }
  return kota;
}

export class ClaudeKotasi {
  private zincir: Promise<unknown> = Promise.resolve();
  private gecmisTarandi = false;

  constructor(private readonly veriKlasoru: string, private readonly gunluk: Pick<Console, "warn"> = console) {}

  get dosya(): string {
    return join(this.veriKlasoru, "claude-kota.json");
  }

  /** Yazmalar sırayla yapılır; biri hata verse de sonrakiler sürer. */
  private sirala<T>(is: () => Promise<T>): Promise<T> {
    const p = this.zincir.then(is);
    this.zincir = p.catch(() => undefined);
    return p;
  }

  private async dosyadan(): Promise<ClaudeKota | null> {
    try {
      return await jsonOku<ClaudeKota>(this.dosya);
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") this.gunluk.warn(`claude-kota.json okunamadı: ${(hata as Error).message}`);
      return null;
    }
  }

  /**
   * stream-json satırına bakar; kota bilgisi varsa kaydeder. Hata yükseltmez (üretimi bozmaz). `baslangic`: satırı
   * yazan Claude sürecinin başladığı an; hesap ondan sonra değiştiyse satır eski hesabındır ve yazılmaz.
   */
  gozle(o: any, an = new Date(), baslangic?: Date): Promise<void> {
    const p = kotaOlayi(o, an);
    if (!p) return Promise.resolve();
    return this.kaydet(p, baslangic);
  }

  /** Okunmuş pencereleri kaydeder (bkz. `gozle`). */
  kaydet(p: ClaudeKota["pencereler"], baslangic?: Date): Promise<void> {
    return this.sirala(async () => {
      const eski = await this.dosyadan();
      const degisim = eski?.hesap_degisimi ? Date.parse(eski.hesap_degisimi) : NaN;
      if (baslangic && Number.isFinite(degisim) && baslangic.getTime() < degisim) return;
      await jsonYaz(this.dosya, kotaBirlestir(eski, p));
    }).catch((hata) => this.gunluk.warn(`Claude kotası kaydedilemedi: ${(hata as Error).message}`));
  }

  /**
   * Claude hesabı değişti: eski hesabın kullanımı silinir (geçmiş akışlara da bakılmaz), varsa yeni hesabın denemede
   * okunan kullanımı yazılır. Değişimden önce başlamış süreçlerin sonraki satırları yok sayılır.
   */
  hesapDegisti(an: Date, ilk?: ClaudeKota["pencereler"]): Promise<void> {
    return this.sirala(async () => {
      this.gecmisTarandi = true;
      await jsonYaz(this.dosya, kotaBirlestir({ pencereler: {}, hesap_degisimi: an.toISOString() }, ilk ?? {}));
    });
  }

  /** Son bilinen kota (`GET /claude-kota`). Kayıt yoksa bir kez geçmiş akışlara bakar. */
  oku(): Promise<ClaudeKota> {
    return this.sirala(async () => {
      let kota = await this.dosyadan();
      if (!kota && !this.gecmisTarandi) {
        this.gecmisTarandi = true;
        kota = await gecmistenBul(this.veriKlasoru);
        if (kota) await jsonYaz(this.dosya, kota);
      }
      return kota ?? { pencereler: {} };
    });
  }
}

const kayitlar = new Map<string, ClaudeKotasi>();

/** Veri klasörü başına tek kayıtçı: çalıştırıcı, sohbet ve sunucu aynı dosyayı sırayla yazar. */
export function claudeKotasi(veriKlasoru: string): ClaudeKotasi {
  let k = kayitlar.get(veriKlasoru);
  if (!k) kayitlar.set(veriKlasoru, (k = new ClaudeKotasi(veriKlasoru)));
  return k;
}
