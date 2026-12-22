/**
 * ayarlar.json → ajan_modelleri (sözleşme → "Ajan modelleri"). Hem sunucuda hem tarayıcıda kullanılır;
 * dosya okumaz. Orkestratördeki karşılığı: orkestrator/src/ajan-modelleri.ts.
 */
export interface AjanSecimi {
  model: string;
  effort: string;
}

export interface AjanModelleriAyari {
  mimari: string;
  opus_effort: string;
  sonnet_effort: string;
  /** Yalnızca elle değiştirilen ajanlar ve alanlar. */
  elle?: Record<string, Partial<AjanSecimi>>;
}

/** sozlesme/ajan-mimarileri.json */
export interface AjanMimarileri {
  varsayilan: AjanModelleriAyari;
  mimariler: Record<string, Record<string, string>>;
}

/** Kayıtlı seçim; hiç kaydedilmemişse veya mimarisi tanınmıyorsa varsayılan. */
export function etkinAyar(ayar: AjanModelleriAyari | undefined, m: AjanMimarileri): AjanModelleriAyari {
  return ayar && m.mimariler[ayar.mimari] ? ayar : m.varsayilan;
}

/** Ajanın mirasla ve (varsa) elle ayarla geçerli modeli ve effort'u. */
export function gecerliSecim(ajan: string, ayar: AjanModelleriAyari, { mimariler }: AjanMimarileri): AjanSecimi {
  const elle = ayar.elle?.[ajan];
  const model = elle?.model ?? mimariler[ayar.mimari][ajan];
  return { model, effort: elle?.effort ?? mirasEffort(model, ayar) };
}

export function mirasEffort(model: string, ayar: AjanModelleriAyari): string {
  return model === "opus" ? ayar.opus_effort : ayar.sonnet_effort;
}

/** Bir ajanın elle ayarını değiştirir; `deger` boşsa o alan yeniden miras alınır. */
export function elleDegistir(ayar: AjanModelleriAyari, ajan: string, alan: keyof AjanSecimi, deger: string): AjanModelleriAyari {
  const secim = { ...ayar.elle?.[ajan], [alan]: deger };
  if (!deger) delete secim[alan];
  const elle = { ...ayar.elle, [ajan]: secim };
  if (Object.keys(secim).length === 0) delete elle[ajan];
  const { elle: _eski, ...kalan } = ayar;
  return Object.keys(elle).length > 0 ? { ...kalan, elle } : kalan;
}

/** Hazır mimari seçilince bütün ajanlar o mimariyi miras alır: elle ayarlar kalkar, effort seviyeleri korunur. */
export function mimariSec(ayar: AjanModelleriAyari, mimari: string): AjanModelleriAyari {
  return { mimari, opus_effort: ayar.opus_effort, sonnet_effort: ayar.sonnet_effort };
}
