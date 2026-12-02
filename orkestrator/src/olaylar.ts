import { appendFile } from "node:fs/promises";
import { simdi } from "./dosya.js";

export type OlayTuru =
  | "baslangic" | "adim" | "ajan_mesaji" | "arac_cagrisi"
  | "arac_sonucu" | "uyari" | "hata" | "bitis";

export interface Olay {
  zaman: string;
  tur: OlayTuru;
  adim?: string;
  ajan?: string;
  mesaj: string;
  veri?: Record<string, unknown>;
}

export type OlayGirdisi = Omit<Olay, "zaman"> & { zaman?: string };

export function kisalt(metin: string, enFazla = 500): string {
  const tek = metin.replace(/\s+/g, " ").trim();
  return tek.length > enFazla ? tek.slice(0, enFazla - 1) + "…" : tek;
}

/**
 * olaylar.jsonl'nin tek yazıcısı. Yazmalar sıraya alınır; böylece satırlar
 * karışmaz ve sıra korunur.
 */
export class OlayYazici {
  private sira: Promise<void> = Promise.resolve();

  constructor(readonly dosya: string) {}

  yaz(girdi: OlayGirdisi): Promise<void> {
    const olay: Olay = { zaman: girdi.zaman ?? simdi(), tur: girdi.tur, mesaj: girdi.mesaj || "(boş mesaj)" };
    if (girdi.adim) olay.adim = girdi.adim;
    if (girdi.ajan) olay.ajan = girdi.ajan;
    if (girdi.veri && Object.keys(girdi.veri).length > 0) olay.veri = girdi.veri;
    const satir = JSON.stringify(olay) + "\n";
    this.sira = this.sira.then(() => appendFile(this.dosya, satir, "utf8"));
    return this.sira;
  }
}
