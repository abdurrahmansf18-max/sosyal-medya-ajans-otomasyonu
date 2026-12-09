/**
 * Panel listeleri için saf tarih gruplama, dönem süzme ve sayfalama yardımcıları.
 * Tarih sınırları İstanbul saat dilimine (Europe/Istanbul) göre hesaplanır.
 */

export type DonemFiltresi = "hepsi" | "bugun" | "son7gun";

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

export function donemIcindeMi(iso: string | undefined, donem: DonemFiltresi, simdi: Date = new Date()): boolean {
  if (donem === "hepsi") return true;
  if (!iso) return false;
  const gun = istanbulGunAnahtari(iso);
  const bugun = istanbulGunAnahtari(simdi);
  if (!gun || !bugun) return false;
  const fark = gunFarki(bugun, gun);
  if (donem === "bugun") return fark === 0;
  return fark >= 0 && fark <= 6;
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
