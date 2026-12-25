/**
 * "Video hazır" ve "Video üretilemedi" bildirimleri: hangi olayın bildirileceği, metinleri ve sesi.
 * Sunucu (`/api/sistem` → `bildirim`) ve tarayıcı (BildirimIzleyici) aynı kuralları kullanır; bu dosya Node'a
 * bağlı değildir.
 */
import { CLAUDE_SINIRI, hataliMi, KALITE_KONTROLU, type CalistirmaDurumu, type OnayKaydi } from "./tipler";

/** Onay bekleyen video (üretimi bitti, kullanıcının kararını bekliyor). */
export interface HazirVideo {
  video_id: string;
  baslik: string;
  calistirma_id: string;
  zaman: string;
}

/** Hatayla biten ve kendiliğinden yeniden denenmeyecek video üretimi. */
export interface DuranUretim {
  calistirma_id: string;
  baslik?: string;
  kod: string;
  zaman: string;
}

export interface BildirimOzeti {
  hazir: HazirVideo[];
  duran: DuranUretim[];
}

/** Her listede en çok bu kadar kayıt döner; yeni olay hep en üsttedir. */
const AZAMI = 10;
/** Bu kadar saatten eski hata bildirilmez (panel sonradan açılınca eski hatalar çalmasın). */
const HATA_PENCERESI_SAAT = 24;

const kimlik = (klasor: string) => klasor.split("/").filter(Boolean).pop() ?? klasor;

/**
 * Onay listesinden ve çalıştırmalardan bildirim özeti. Kullanıcının durdurduğu iş ve Claude sınırından sonra
 * kendiliğinden yeniden denenecek iş "duran" sayılmaz; yeniden deneme de durursa o bildirilir.
 */
export function bildirimOzeti(videolar: OnayKaydi[], calistirmalar: CalistirmaDurumu[], simdi = Date.now()): BildirimOzeti {
  const hazir = videolar
    .filter((v) => v.durum === "bekliyor")
    .map((v) => ({ video_id: v.video_id, baslik: v.baslik, calistirma_id: kimlik(v.calistirma_klasoru), zaman: v.olusturma_zamani }))
    .sort((a, b) => b.zaman.localeCompare(a.zaman))
    .slice(0, AZAMI);

  const yenidenDenenen = new Set(calistirmalar.map((c) => c.yeniden_deneme?.onceki).filter(Boolean));
  const sinir = simdi - HATA_PENCERESI_SAAT * 3_600_000;
  const duran = calistirmalar
    .filter((c) => c.tur === "icerik" && hataliMi(c) && c.bitis && Date.parse(c.bitis) >= sinir && !yenidenDenenen.has(c.calistirma_id))
    .map((c) => ({ calistirma_id: c.calistirma_id, ...(c.video_basligi ? { baslik: c.video_basligi } : {}), kod: c.hata?.kod ?? "HATA", zaman: c.bitis! }))
    .sort((a, b) => b.zaman.localeCompare(a.zaman))
    .slice(0, AZAMI);

  return { hazir, duran };
}

export type BildirimTuru = "hazir" | "durdu" | "paylasilamadi";

/** Ekranda, masaüstünde ve telefonda gösterilen tek bildirim. */
export interface Bildirim {
  /** Aynı olay iki kez bildirilmesin diye: `hazir:<video_id>`, `durdu:<calistirma_id>`… */
  anahtar: string;
  tur: BildirimTuru;
  baslik: string;
  metin: string;
  /** Bildirime dokununca açılacak panel sayfası. */
  baglanti: string;
  /** Dokununca açılan sayfanın düğme adı. */
  eylem: string;
}

function durmaNedeni(kod: string): string {
  if (kod === KALITE_KONTROLU) return "Kalite kontrolünden geçmedi, onaya gönderilmedi.";
  if (kod === CLAUDE_SINIRI) return "Claude kullanım sınırı doldu; yeniden deneme de durdu.";
  if (kod === "BELLEK_YETERSIZ") return "Ekran kartının belleği yetmedi; ekran kartını kullanan başka bir programı kapatıp yeniden başlatın.";
  return "Nedeni Çalıştırmalar ekranında.";
}

/** Başlığın ardına cümle gelecekse nokta konur; soru veya ünlemle bitiyorsa konmaz ("…düşmez?. " olmasın). */
const cumle = (baslik: string) => (/[.!?…]$/.test(baslik.trim()) ? `${baslik.trim()} ` : `${baslik.trim()}. `);

export function hazirBildirimi(v: HazirVideo): Bildirim {
  return { anahtar: `hazir:${v.video_id}`, tur: "hazir", baslik: "Video hazır", metin: v.baslik, baglanti: "/onay", eylem: "İncele ve onayla" };
}

export function durduBildirimi(d: DuranUretim): Bildirim {
  return {
    anahtar: `durdu:${d.calistirma_id}`,
    tur: "durdu",
    baslik: "Video üretilemedi",
    metin: `${d.baslik ? cumle(d.baslik) : ""}${durmaNedeni(d.kod)}`,
    baglanti: `/calistirmalar/${d.calistirma_id}`,
    eylem: "Ayrıntı",
  };
}

/** Paylaşılamayan video (onaylı video Instagram'a gönderilemedi). */
export function paylasilamadiBildirimi(s: { calistirma_id: string; baslik: string; yenidenDenenecek: boolean }): Bildirim {
  return {
    anahtar: `paylasilamadi:${s.calistirma_id}`,
    tur: "paylasilamadi",
    baslik: "Video paylaşılamadı",
    metin: `${cumle(s.baslik)}${s.yenidenDenenecek ? "Kendiliğinden yeniden denenecek." : "Panelden yeniden deneyin."}`,
    baglanti: `/calistirmalar/${s.calistirma_id}`,
    eylem: "Ayrıntı",
  };
}

/** Özetteki bütün olaylar, yeniden eskiye. */
export function bildirimler(ozet: BildirimOzeti, hatalar = true): Bildirim[] {
  return [...ozet.hazir.map(hazirBildirimi), ...(hatalar ? ozet.duran.map(durduBildirimi) : [])];
}

/**
 * Bu sekmede yeni görülen olaylar. `bilinen` yoksa (sekme yeni açıldı) hiçbir şey bildirilmez: o an listede olanlar
 * zaten ekranda görünür; yalnızca sekme açıkken ortaya çıkanlar bildirilir.
 */
export function yeniOlaylar(bilinen: ReadonlySet<string> | null, ozet: BildirimOzeti, hatalar = true): { yeni: Bildirim[]; bilinen: Set<string> } {
  const hepsi = bildirimler(ozet, true);
  const sonraki = new Set([...(bilinen ?? []), ...hepsi.map((b) => b.anahtar)]);
  // Sınırsız büyümesin: en çok son 200 anahtar.
  const kirpilmis = new Set([...sonraki].slice(-200));
  if (!bilinen) return { yeni: [], bilinen: kirpilmis };
  const yeni = hepsi.filter((b) => !bilinen.has(b.anahtar) && (hatalar || b.tur === "hazir"));
  return { yeni, bilinen: kirpilmis };
}

/* ------------------------------------------------------------------ ses */

const ORNEKLEME = 22_050;

/** Çan benzeri nota: temel ton ve hafif üst tını, yumuşak giriş, üstel sönüm. */
function nota(ornekler: Float32Array, baslaSn: number, frekans: number, sureSn: number, guc: number) {
  const bas = Math.round(baslaSn * ORNEKLEME);
  const n = Math.min(Math.round(sureSn * ORNEKLEME), ornekler.length - bas);
  for (let i = 0; i < n; i++) {
    const t = i / ORNEKLEME;
    const giris = Math.min(1, t / 0.006);
    const sonum = Math.exp(-t * 4.2);
    const dalga = Math.sin(2 * Math.PI * frekans * t) + 0.32 * Math.sin(2 * Math.PI * frekans * 2.01 * t) * Math.exp(-t * 6);
    ornekler[bas + i] += guc * giris * sonum * dalga;
  }
}

/**
 * Bildirim sesi, 16 bit mono WAV olarak. Dosya veya dış ses kullanılmaz (telif yok): sesler burada üretilir.
 * Hazır: yükselen üç nota (Mi, Sol diyez, Si); hata ve paylaşılamadı: alçalan iki nota, daha kısık.
 */
export function bildirimSesi(tur: BildirimTuru): Uint8Array {
  const hazir = tur === "hazir";
  const notalar: [number, number][] = hazir ? [[0, 659.25], [0.14, 830.61], [0.28, 987.77]] : [[0, 523.25], [0.2, 392]];
  const sure = hazir ? 1.3 : 1.1;
  const ornekler = new Float32Array(Math.round(sure * ORNEKLEME));
  for (const [bas, f] of notalar) nota(ornekler, bas, f, sure - bas, hazir ? 0.3 : 0.26);
  // Sonda tıkırtı olmasın: son 40 ms sıfıra iner.
  const son = Math.round(0.04 * ORNEKLEME);
  for (let i = 0; i < son; i++) ornekler[ornekler.length - 1 - i] *= i / son;

  const veri = ornekler.length * 2;
  const wav = new Uint8Array(44 + veri);
  const g = new DataView(wav.buffer);
  const yaz = (yer: number, metin: string) => [...metin].forEach((h, i) => g.setUint8(yer + i, h.charCodeAt(0)));
  yaz(0, "RIFF");
  g.setUint32(4, 36 + veri, true);
  yaz(8, "WAVE");
  yaz(12, "fmt ");
  g.setUint32(16, 16, true);
  g.setUint16(20, 1, true); // PCM
  g.setUint16(22, 1, true); // mono
  g.setUint32(24, ORNEKLEME, true);
  g.setUint32(28, ORNEKLEME * 2, true);
  g.setUint16(32, 2, true);
  g.setUint16(34, 16, true);
  yaz(36, "data");
  g.setUint32(40, veri, true);
  for (let i = 0; i < ornekler.length; i++) g.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ornekler[i])) * 0x7fff, true);
  return wav;
}
