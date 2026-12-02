import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { modOku } from "./ayarlar.js";
import { atomikJsonYaz, veriYolu } from "./dosya.js";
import { AracHatasi } from "./hatalar.js";
import { type Gonderi, InstagramIstemcisi } from "./instagram.js";
import type { Dogrulayici } from "./sema.js";

export interface IstatistikIstegi {
  medya_idleri: string[];
  cikti_dosyasi?: string;
}

export interface Istatistik {
  toplama_zamani: string;
  gonderiler: Gonderi[];
}

export interface Ortam {
  calismaDizini: string;
  ayarlarDosyasi: string;
  sozlesmeKlasoru: string;
  token: string;
  graphUrl: string;
  graphSurum: string;
  fetch: typeof fetch;
  simdi: () => Date;
  dogrulayici: Dogrulayici;
}

const SAYISAL = ["izlenme", "erisim", "begeni", "yorum", "kaydetme", "paylasim"] as const;

export function utcSimdi(t: Date): string {
  return t.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Sahte mod (sözleşme → "Sahte mod"): istekteki her medya kimliği için ornekler/istatistik.json
 * içindeki ilk gönderinin sayısal değerleri o kimlikle döner. İnternete istek gönderilmez.
 */
async function sahteTopla(istek: IstatistikIstegi, o: Ortam): Promise<Gonderi[]> {
  let ilk: any;
  try {
    const ornek = JSON.parse(await readFile(join(o.sozlesmeKlasoru, "ornekler", "istatistik.json"), "utf8"));
    ilk = ornek.gonderiler[0];
  } catch {
    throw new AracHatasi("ORNEK_BULUNAMADI", `Sahte mod örneği okunamadı: ${o.sozlesmeKlasoru}/ornekler/istatistik.json`);
  }
  return istek.medya_idleri.map((medya_id) => {
    const g: Gonderi = { medya_id };
    for (const alan of SAYISAL) if (typeof ilk[alan] === "number") g[alan] = ilk[alan];
    return g;
  });
}

async function gercekTopla(istek: IstatistikIstegi, o: Ortam, ilerle: (oran: number) => void): Promise<Gonderi[]> {
  if (!o.token) {
    throw new AracHatasi("ANAHTAR_YOK", "Gerçek mod seçili ama INSTAGRAM_ACCESS_TOKEN tanımlı değil (.env).");
  }
  const istemci = new InstagramIstemcisi({ token: o.token, graphUrl: o.graphUrl, surum: o.graphSurum, fetch: o.fetch });
  const sonuc: Gonderi[] = [];
  for (const [i, id] of istek.medya_idleri.entries()) {
    sonuc.push(await istemci.gonderiGetir(id));
    ilerle((i + 1) / istek.medya_idleri.length);
  }
  return sonuc;
}

export async function istatistikTopla(
  istek: IstatistikIstegi,
  o: Ortam,
  ilerle: (oran: number) => void = () => {},
): Promise<Istatistik> {
  // Çıktı yolu işe başlamadan denetlenir: hatalı yolda Instagram'a hiç istek gitmez.
  const ciktiYolu = istek.cikti_dosyasi ? veriYolu(o.calismaDizini, istek.cikti_dosyasi) : null;
  const mod = modOku(o.ayarlarDosyasi);
  const gonderiler = mod === "sahte" ? await sahteTopla(istek, o) : await gercekTopla(istek, o, ilerle);
  const sonuc: Istatistik = { toplama_zamani: utcSimdi(o.simdi()), gonderiler };

  const hata = o.dogrulayici.dogrula("istatistik", sonuc);
  if (hata) throw new AracHatasi("SONUC_GECERSIZ", `Sonuç istatistik şemasına uymuyor: ${hata}`);
  if (ciktiYolu) await atomikJsonYaz(ciktiYolu, sonuc);
  return sonuc;
}
