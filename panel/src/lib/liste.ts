/**
 * Panel listeleri için saf tarih gruplama ve sayfalama yardımcıları.
 * Tarih sınırları İstanbul saat dilimine (Europe/Istanbul) göre hesaplanır.
 */

const GUN_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const TR_TARIH_FORMAT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function istanbulGunAnahtari(deger: string | Date): string | null {
  const d = deger instanceof Date ? deger : new Date(deger);
  if (Number.isNaN(d.getTime())) return null;
  return GUN_FORMAT.format(d); // YYYY-MM-DD
}

function gunFarki(bugunAnahtar: string, hedefAnahtar: string): number {
  const b = Date.parse(`${bugunAnahtar}T00:00:00Z`);
  const h = Date.parse(`${hedefAnahtar}T00:00:00Z`);
  return Math.round((b - h) / 86_400_000);
}

export function gunEtiketi(gunAnahtari: string, bugunAnahtari: string): string {
  const fark = gunFarki(bugunAnahtari, gunAnahtari);
  if (fark === 0) return "Bugün";
  if (fark === 1) return "Dün";
  const d = new Date(`${gunAnahtari}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return gunAnahtari;
  return TR_TARIH_FORMAT.format(d);
}

export interface TarihGrubu<T> {
  gun: string;
  etiket: string;
  bugunMu: boolean;
  ogeler: T[];
}

export function tariheGoreGrupla<T>(ogeler: T[], zamanSec: (o: T) => string | undefined, simdi: Date = new Date()): TarihGrubu<T>[] {
  const bugun = istanbulGunAnahtari(simdi) ?? "1970-01-01";
  const harita = new Map<string, TarihGrubu<T>>();
  for (const oge of ogeler) {
    const z = zamanSec(oge);
    const gun = (z ? istanbulGunAnahtari(z) : null) ?? "tarihsiz";
    let grup = harita.get(gun);
    if (!grup) {
      grup = {
        gun,
        etiket: gun === "tarihsiz" ? "Tarihsiz" : gunEtiketi(gun, bugun),
        bugunMu: gun === bugun,
        ogeler: [],
      };
      harita.set(gun, grup);
    }
    grup.ogeler.push(oge);
  }
  return Array.from(harita.values());
}

export interface SayfaSonucu<T> {
  ogeler: T[];
  sayfa: number;
  toplamSayfa: number;
  toplam: number;
  baslangic: number;
  bitis: number;
}

export function sayfala<T>(ogeler: T[], istenenSayfa: number, boyut: number): SayfaSonucu<T> {
  const gecerliBoyut = Math.max(1, Math.floor(boyut));
  const toplam = ogeler.length;
  const toplamSayfa = Math.max(1, Math.ceil(toplam / gecerliBoyut));
  const sayfa = Math.min(Math.max(1, Math.floor(istenenSayfa || 1)), toplamSayfa);
  const basIndeks = (sayfa - 1) * gecerliBoyut;
  const dilim = ogeler.slice(basIndeks, basIndeks + gecerliBoyut);
  return {
    ogeler: dilim,
    sayfa,
    toplamSayfa,
    toplam,
    baslangic: toplam === 0 ? 0 : basIndeks + 1,
    bitis: basIndeks + dilim.length,
  };
}

const BIRLER = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const ONLAR = ["", "on", "yirmi", "otuz", "kırk", "elli"];
/** Sayının okunuşundaki son sözcüğe göre bulunma eki. */
const EK: Record<string, string> = {
  sıfır: "da", bir: "de", iki: "de", üç: "te", dört: "te", beş: "te", altı: "da", yedi: "de", sekiz: "de", dokuz: "da",
  on: "da", yirmi: "de", otuz: "da", kırk: "ta", elli: "de",
};

/**
 * Saat, Türkçe bulunma ekiyle: "14:50'de", "15:00'te", "09:30'da". Bugün değilse önünde gün
 * ("yarın 09:00'da", "25 Aralık 09:00'da"). Çalıştırıcıdaki `saatte` ile aynı kural.
 */
export function saatte(iso: string, simdi: Date = new Date()): string {
  const d = new Date(iso);
  const saat = d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
  const [hh, mm] = saat.split(":").map(Number);
  const n = mm || hh;
  const ek = EK[n % 10 ? BIRLER[n % 10] : n === 0 ? "sıfır" : ONLAR[Math.floor(n / 10)]] ?? "de";
  const gun = istanbulGunAnahtari(d);
  const onek =
    gun === istanbulGunAnahtari(simdi) ? "" : gun === istanbulGunAnahtari(new Date(simdi.getTime() + 86_400_000)) ? "yarın " : `${d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" })} `;
  return `${onek}${saat}'${ek}`;
}
