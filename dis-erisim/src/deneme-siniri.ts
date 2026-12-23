/**
 * Yanlış parola sınırı. İki sayaç birlikte çalışır: aynı adresten gelenler ve toplam. Toplam sayaç,
 * adresini sürekli değiştiren birinin denemesini de durdurur; açık oturumlar bundan etkilenmez.
 */
export class DenemeSiniri {
  private kayitlar: { adres: string; zaman: number }[] = [];

  constructor(
    private readonly simdi: () => number = Date.now,
    readonly adresBasina = 5,
    readonly toplam = 40,
    readonly pencereMs = 15 * 60_000,
  ) {}

  /** Yeni deneme yapılabilene kadar kalan süre (ms); 0 ise denenebilir. */
  bekleme(adres: string): number {
    const simdi = this.simdi();
    this.kayitlar = this.kayitlar.filter((k) => simdi - k.zaman < this.pencereMs);
    const adresin = this.kayitlar.filter((k) => k.adres === adres);
    const kalan = (liste: typeof this.kayitlar, sinir: number) =>
      liste.length < sinir ? 0 : liste[liste.length - sinir].zaman + this.pencereMs - simdi;
    return Math.max(kalan(adresin, this.adresBasina), kalan(this.kayitlar, this.toplam));
  }

  /** Denemeyi baştan yanlış sayar; böylece aynı anda gelen istekler sınırı aşamaz. */
  say(adres: string): void {
    this.kayitlar.push({ adres, zaman: this.simdi() });
  }

  basarili(adres: string): void {
    this.kayitlar = this.kayitlar.filter((k) => k.adres !== adres);
  }
}
